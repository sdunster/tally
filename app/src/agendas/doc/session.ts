import { GraphQLRequestError } from '@/api/graphql';
import type { Party } from '@/parties/types';

import {
  changedLinks,
  limitNoun,
  linkCount,
  linkedIds,
  linkIdsOf,
  linkState,
  MAX_LINKS,
  remainingFor,
  shownRows,
  textForRows,
  withoutRow,
  withRows,
  type LinkRow,
  type LinkState,
} from '../links';
import { orderItems, sameOrder } from '../logic';
import { mergeMeeting, nobodysByDefault, withItem } from '../run';
import type { AgendaItem, AgendaItemInput, AgendaItemPatch, MeetingDetail, MeetingsApi } from '../types';
import { placed } from './rows';

// How often a change is tried against a newer version of the item before giving up.
const ATTEMPTS = 3;

// The API reads a meeting's items from an index that can be a moment behind: for this long
// after adding or deleting an item, a read may still say otherwise.
const LAG_MS = 5000;

// The API keeps text as written, except that nothing but spaces is no text.
const kept = (text: string) => (text.trim() ? text : '');

const isConflict = (e: unknown) => e instanceof GraphQLRequestError && e.code === 'CONFLICT';

// Someone else changed the text the member was writing: `item` is as the API has it now.
export class TextConflict extends Error {
  constructor(readonly item: AgendaItem) {
    super('Someone else changed this item’s text.');
  }
}

// One meeting being read and written. Changes go out one at a time, in the order made, each
// against the item as it then is: so a link added while the text is still saving doesn't
// conflict with it, and items typed one after another stay in that order.
export class MeetingSession {
  meeting: MeetingDetail | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  // Changes waiting or under way, and how many there have been: a read that overlaps one may
  // be from before it, and is thrown away.
  private pending = 0;
  private changes = 0;
  private stale = false;
  // The item each draft became, by the draft's key.
  private became = new Map<string, string>();
  // The text given to items named after what was put on them, until a member changes it.
  private autoNames = new Map<string, string>();
  // When each item was added or deleted here.
  private recent = new Map<string, number>();
  // What was sent for each draft that hasn't been added as far as we know, and the items there
  // were before: it may have been, and only the answer lost.
  private sent = new Map<string, { input: AgendaItemInput; before: Set<string> }>();

  constructor(
    private readonly api: MeetingsApi,
    readonly id: string,
    private readonly onChange: (meeting: MeetingDetail | null) => void,
  ) {}

  private show(meeting: MeetingDetail | null) {
    this.meeting = meeting && { ...meeting, items: orderItems(meeting.items) };
    this.onChange(this.meeting);
  }

  // The meeting as just read, without going back on what was changed here a moment ago.
  private merged(found: MeetingDetail): MeetingDetail {
    const mine = this.meeting?.items ?? [];
    const isRecent = (id: string) => Date.now() - (this.recent.get(id) ?? -Infinity) < LAG_MS;
    const { items, ...meeting } = mergeMeeting(this.meeting, found);
    return {
      ...meeting,
      items: [
        ...items.filter((i) => !isRecent(i.id) || mine.some((m) => m.id === i.id)),
        ...mine.filter((m) => isRecent(m.id) && !items.some((i) => i.id === m.id)),
      ],
    };
  }

  private enqueue<T>(change: () => Promise<T>): Promise<T> {
    this.pending++;
    const turn = this.tail.then(change).finally(() => {
      this.pending--;
      this.changes++;
      if (this.pending === 0 && this.stale) {
        this.stale = false;
        this.load().catch(() => {});
      }
    });
    this.tail = turn.catch(() => {});
    return turn;
  }

  // Resolves once every change made so far has gone out (or failed).
  idle(): Promise<unknown> {
    return this.tail;
  }

  // Reads the meeting again. Null if it has been deleted.
  async load(): Promise<MeetingDetail | null> {
    const { changes } = this;
    const found = await this.api.get(this.id);
    if (this.pending > 0) this.stale = true;
    else if (changes !== this.changes) return this.load();
    else this.show(found && this.merged(found));
    return this.meeting;
  }

  // The item a draft became, or null while it is only a draft.
  itemFor = (place: string): string | null => this.became.get(place) ?? null;

  private item(id: string): AgendaItem {
    const item = this.meeting?.items.find((i) => i.id === id);
    if (!item) throw new Error('This item has been deleted.');
    return item;
  }

  private took(item: AgendaItem): AgendaItem {
    if (this.meeting) this.show(withItem(this.meeting, item));
    return item;
  }

  // Changes an item by what `patchOf` makes of it as it is now (null for nothing to do),
  // again if someone else changed it first.
  private async patch(id: string, patchOf: (item: AgendaItem) => AgendaItemPatch | null): Promise<AgendaItem> {
    for (let attempt = 1; ; attempt++) {
      const item = this.item(id);
      const patch = patchOf(item);
      if (!patch || Object.keys(patch).length === 0) return item;
      try {
        return this.took(await this.api.patchItem(id, item.version, patch));
      } catch (e) {
        if (!isConflict(e) || attempt >= ATTEMPTS) throw e;
        const latest = await this.api.getItem(id);
        if (!latest) throw new Error('This item has been deleted.');
        this.took(latest);
      }
    }
  }

  // Saves text written over `base`. Throws TextConflict, saving nothing, if the item's text
  // is no longer that; a change to anything else of the item doesn't matter.
  saveText(id: string, text: string, base: string): Promise<AgendaItem> {
    return this.enqueue(() =>
      this.patch(id, (item) => {
        if (item.text === kept(text)) return null;
        // A name it was given here while this was being written isn't anyone's text to keep.
        const named = this.autoNames.get(id) === item.text;
        if (item.text.trim() !== base.trim() && !named) throw new TextConflict(item);
        return { text };
      }),
    );
  }

  // Null for nobody.
  setOwner(id: string, owner: Party | null): Promise<AgendaItem> {
    return this.enqueue(() => this.patch(id, () => ({ presenter: owner })));
  }

  private relink(id: string, change: (state: LinkState) => LinkState): Promise<AgendaItem> {
    return this.patch(id, (item) => {
      const next = change(linkState(item));
      const patch: AgendaItemPatch = changedLinks(next, linkIdsOf(item));
      const rows = shownRows(next);
      if (Object.keys(patch).length > 0 && rows.length > 0 && this.autoNames.get(id) === item.text) {
        patch.text = textForRows(rows);
        this.autoNames.set(id, patch.text);
      }
      return patch;
    });
  }

  private checkRoom(state: LinkState, rows: LinkRow[]) {
    let next = state;
    for (const row of rows) {
      if (!linkedIds(next, row.kind).includes(row.id) && remainingFor(next, row.kind) === 0) {
        throw new Error(`An item can hold at most ${MAX_LINKS} ${limitNoun(row.kind)}.`);
      }
      next = withRows(next, [row]);
    }
  }

  private async link(id: string, rows: LinkRow[]): Promise<AgendaItem> {
    return this.relink(id, (state) => {
      this.checkRoom(state, rows);
      return withRows(state, rows);
    });
  }

  // Puts things on an item, or on what a draft became; if it was never added, they become a
  // new item named after them, after `after`.
  attach(place: string, rows: LinkRow[], after: string | null = null): Promise<AgendaItem> {
    return this.enqueue(() => {
      const id = this.became.get(place) ?? place;
      return this.meeting?.items.some((i) => i.id === id)
        ? this.link(id, rows)
        : this.create({ text: '', rows }, after);
    });
  }

  // Takes something off an item. One with no text and nothing else on it goes too.
  detach(id: string, row: LinkRow): Promise<void> {
    return this.enqueue(() => this.unlink(id, row));
  }

  private async unlink(id: string, row: LinkRow): Promise<void> {
    const item = this.item(id);
    if (!item.text.trim() && linkCount(item) <= 1) return this.drop(id);
    await this.relink(id, (state) => withoutRow(state, row.kind, row.id));
  }

  // Moves something to another item, or to a new one after it (null). It is put there before
  // it is taken off, so a failure never loses it.
  moveLink(row: LinkRow, from: string, to: string | null): Promise<void> {
    return this.enqueue(async () => {
      if (to === null) await this.create({ text: '', rows: [row] }, from);
      else await this.link(to, [row]);
      await this.unlink(from, row);
    });
  }

  // Adds an item after `after` (an item or a draft; null for the end). With no text it is
  // named after what is put on it. `owner` is null for nobody, and left out for whoever it is
  // by default (see `nobodysByDefault`). `key` is the draft it was.
  add(
    input: { text: string; owner?: Party | null; rows?: LinkRow[] },
    after: string | null,
    key?: string,
  ): Promise<AgendaItem> {
    return this.enqueue(() => this.create({ rows: [], ...input }, after, key));
  }

  private async create(
    { text, owner, rows }: { text: string; owner?: Party | null; rows: LinkRow[] },
    after: string | null,
    key?: string,
  ): Promise<AgendaItem> {
    const empty = linkState(NOTHING);
    this.checkRoom(empty, rows);
    const named = !text.trim();
    const nobodys = this.meeting !== null && nobodysByDefault(this.meeting.status);
    const presenter = owner === undefined && nobodys ? null : owner;
    const input = { text: named ? textForRows(rows) : text, presenter, ...withRows(empty, rows).ids };
    const item = (key && (await this.arrived(key, input))) || (await this.send(input, key));
    if (named) this.autoNames.set(item.id, item.text);
    if (key) {
      this.became.set(key, item.id);
      this.sent.delete(key);
    }
    this.recent.set(item.id, Date.now());
    if (this.meeting) {
      const others = this.meeting.items.filter((i) => i.id !== item.id);
      this.show({ ...this.meeting, items: [...others, item] });
    }
    const beside = after === null ? null : (this.became.get(after) ?? after);
    if (beside !== null && this.meeting?.items.some((i) => i.id === beside)) {
      // The API adds at the end. The item is there whether or not it can then be moved.
      await this.reorder(item.id, beside).catch(() => {});
    }
    return item;
  }

  private send(input: AgendaItemInput, key?: string): Promise<AgendaItem> {
    if (key) {
      const before = this.sent.get(key)?.before ?? new Set(this.meeting?.items.map((i) => i.id));
      this.sent.set(key, { input, before });
    }
    return this.api.createItem(this.id, input);
  }

  // The item a draft became when it was sent before, if it did after all: sending it again
  // would add it twice. Brought up to date if the draft has been changed since.
  private async arrived(key: string, input: AgendaItemInput): Promise<AgendaItem | null> {
    const sent = this.sent.get(key);
    if (!sent) return null;
    const found = await this.api.get(this.id);
    const others = new Set([...sent.before, ...this.became.values()]);
    const links = (of: AgendaItemInput) => JSON.stringify(linkIdsOf({ ...NOTHING, ...of }));
    const same = (i: AgendaItem) => i.text === kept(sent.input.text) && links({ ...i }) === links(sent.input);
    const item = found?.items.find((i) => !others.has(i.id) && same(i));
    if (!found || !item) return null;
    this.show(this.merged(found));
    return JSON.stringify(input) === JSON.stringify(sent.input) ? item : this.patch(item.id, () => input);
  }

  // Moves an item to just after another, or first (null).
  move(id: string, after: string | null): Promise<void> {
    return this.enqueue(() => this.reorder(id, after));
  }

  private async reorder(id: string, after: string | null): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      const before = this.meeting;
      const items = before?.items ?? [];
      const ids = items.map((i) => i.id);
      const order = placed(ids, id, after);
      if (sameOrder(ids, order)) return;
      // Shown where it is going at once.
      if (this.meeting) {
        this.show({ ...this.meeting, items: items.map((i) => ({ ...i, position: order.indexOf(i.id) + 1 })) });
      }
      try {
        // Moving an item makes a new version of it.
        const moved = await this.api.reorderItems(this.id, order);
        if (this.meeting) this.show(moved.reduce(withItem, this.meeting));
        return;
      } catch (e) {
        // If it was refused, someone else has added, deleted or moved one, and the order to
        // work from is what the meeting has now.
        const found = await this.api.get(this.id).catch(() => null);
        this.meeting = before;
        this.show(found ? this.merged(found) : before);
        if (!found || !(e instanceof GraphQLRequestError) || attempt >= ATTEMPTS) throw e;
      }
    }
  }

  remove(id: string): Promise<void> {
    return this.enqueue(() => this.drop(id));
  }

  private async drop(id: string): Promise<void> {
    await this.api.removeItem(id);
    this.recent.set(id, Date.now());
    if (this.meeting) this.show({ ...this.meeting, items: this.meeting.items.filter((i) => i.id !== id) });
  }

  // Starts, finishes or reopens the meeting.
  setStatus(act: 'start' | 'finish'): Promise<MeetingDetail> {
    return this.enqueue(async () => {
      if (!this.meeting) throw new Error('The meeting hasn’t loaded yet.');
      const next = await this.api[act](this.id, this.meeting.version);
      this.show(next);
      return next;
    });
  }
}

// What a new item has on it.
export const NOTHING = {
  taskIds: [],
  equipmentIds: [],
  onCallRoleIds: [],
  photoAssetIds: [],
  noteIds: [],
  documentIds: [],
  calendarEventIds: [],
  reservationIds: [],
  tasks: [],
  equipment: [],
  onCallRoles: [],
  photos: [],
  notes: [],
  documents: [],
  calendarEvents: [],
  reservations: [],
};
