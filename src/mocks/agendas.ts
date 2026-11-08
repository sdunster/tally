import { GraphQLRequestError } from '@/api/graphql';
import type {
  AgendaItem,
  AgendaItemInput,
  AgendaItemSummary,
  Meeting,
  MeetingInput,
  MeetingsApi,
} from '@/agendas/types';
import type { OnCallPerson } from '@/oncall/types';

import { mockContact } from './contacts';

// An in-memory stand-in for SESLogin's Agendas API, used with EXPO_PUBLIC_MOCK_AUTH=1. It
// follows the server's rules (see SESLogin's api/README.md "Agendas"), so the screens can
// be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';
// The signed-in mock member, who is the presenter of a topic that names nobody.
const ME_ID = 'mock-me';

let nextId = 1;
const newId = () => `mock-meeting-${nextId++}`;

// A meeting as stored: its topics are kept apart and added on the way out.
type Row = Omit<Meeting, 'items'>;
const rows: Row[] = [];
const itemRows: AgendaItem[] = [];
const delay = () => new Promise((r) => setTimeout(r, 150));
const now = () => Math.floor(Date.now() / 1000);
let nextItemId = 1;
const newItemId = () => `mock-topic-${nextItemId++}`;
let seeded = false;

// A few meetings at Kiama, around today.
function seed() {
  if (seeded) return;
  seeded = true;
  const at = (days: number, hour: number, minute = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, minute, 0, 0);
    return Math.floor(d.getTime() / 1000);
  };
  const add = (title: string, startsAt: number, extra: Partial<Row> = {}) =>
    rows.push({
      id: newId(),
      locationId: 'kiama',
      title,
      description: '',
      startsAt,
      startedAt: null,
      finishedAt: null,
      status: 'PLANNED',
      version: 1,
      createdBy: 'sam.lee@example.com',
      updatedBy: null,
      ...extra,
    });
  add('Monthly unit meeting', at(11, 19, 30), { description: 'Training room' });
  add('Training planning', at(22, 9));
  add('Storm season briefing', at(-14, 19), {
    description: 'Training room',
    startedAt: at(-14, 19, 5),
    finishedAt: at(-14, 20, 30),
    status: 'FINISHED',
  });
  add('Monthly unit meeting', at(-28, 19, 30), {
    startedAt: at(-28, 19, 30),
    finishedAt: at(-28, 21),
    status: 'FINISHED',
  });

  // Topics for the first meeting: one added by someone else for another presenter, and a
  // note of what was decided on the last.
  const first = rows[0].id;
  const topic = (text: string, presenter: string, createdBy: string, extra: Partial<AgendaItem> = {}) =>
    itemRows.push({
      id: newItemId(),
      meetingId: first,
      locationId: 'kiama',
      text,
      presenter: person(presenter),
      presenterId: presenter,
      position: itemRows.filter((i) => i.meetingId === first).length + 1,
      version: 1,
      createdAt: now(),
      createdBy: person(createdBy) ? personName(person(createdBy)!) : null,
      createdById: createdBy,
      updatedAt: now(),
      updatedBy: null,
      ...extra,
    });
  topic(
    '## Vehicle servicing schedule\n\nThe Cat 1 is due for its **12-month service**. Who can drive it to the dealer?\n\n- Book it in for December\n- Check the loan vehicle',
    'm1',
    ME_ID,
  );
  topic('On-call roster for December', ME_ID, ME_ID);
  topic('Storeroom clean-up', 'm2', 'm1');
}

function live(id: string): Row {
  seed();
  const row = rows.find((m) => m.id === id);
  if (!row) throw new GraphQLRequestError('Meeting not found', 'NOT_FOUND');
  return row;
}

// The row to change, if `expectedVersion` is current.
function current(id: string, expectedVersion: number): Row {
  const row = live(id);
  if (row.version !== expectedVersion) {
    throw new GraphQLRequestError('This meeting was changed by someone else. Reload it and try again.', 'CONFLICT');
  }
  return row;
}

function check(input: MeetingInput): MeetingInput {
  const title = input.title.trim();
  if (!title) throw new GraphQLRequestError('A meeting needs a title', 'BAD_REQUEST');
  return { title, description: input.description.trim(), startsAt: input.startsAt };
}

function person(id: string): OnCallPerson | null {
  if (id === ME_ID) return { id: ME_ID, firstName: 'Alex', lastName: 'Morgan' };
  const c = mockContact(id);
  return c ? { id: c.id, firstName: c.preferredName || c.firstName, lastName: c.lastName } : null;
}

function personName(p: OnCallPerson): string {
  return `${p.firstName} ${p.lastName}`.trim();
}

const summary = (i: AgendaItem): AgendaItemSummary => ({
  id: i.id,
  meetingId: i.meetingId,
  text: i.text,
  presenter: i.presenter,
  presenterId: i.presenterId,
  position: i.position,
  createdBy: i.createdBy,
  createdById: i.createdById,
  createdAt: i.createdAt,
  version: i.version,
});

// The meeting's live topics, in order.
function itemsOf(meetingId: string): AgendaItem[] {
  return itemRows.filter((i) => i.meetingId === meetingId).sort((a, b) => a.position - b.position);
}

function view(row: Row): Meeting {
  return { ...row, items: itemsOf(row.id).map(summary) };
}

function change(row: Row, fields: Partial<Row>): Meeting {
  Object.assign(row, fields, { version: row.version + 1, updatedBy: ME });
  return view(row);
}

function liveItem(id: string): AgendaItem {
  seed();
  const row = itemRows.find((i) => i.id === id);
  if (!row) throw new GraphQLRequestError('Agenda item not found', 'NOT_FOUND');
  return row;
}

function checkItem(input: AgendaItemInput) {
  const text = input.text.trim();
  if (!text) throw new GraphQLRequestError('A topic needs some text', 'BAD_REQUEST');
  if (text.length > 20000) throw new GraphQLRequestError('The text is too long', 'BAD_REQUEST');
  const presenter = input.presenterId ? person(input.presenterId) : null;
  if (input.presenterId && !presenter) throw new GraphQLRequestError('That member wasn’t found', 'NOT_FOUND');
  return { text, presenter };
}

export const mockMeetingsApi: MeetingsApi = {
  async list(locationId, { startsAfter, startsBefore, newestFirst, limit }) {
    await delay();
    seed();
    const found = rows
      .filter(
        (m) =>
          m.locationId === locationId &&
          (startsAfter === undefined || m.startsAt >= startsAfter) &&
          (startsBefore === undefined || m.startsAt < startsBefore),
      )
      .sort((a, b) => (newestFirst ? b.startsAt - a.startsAt : a.startsAt - b.startsAt));
    return found.slice(0, Math.min(limit ?? 50, 200)).map(view);
  },

  async get(id) {
    await delay();
    seed();
    const row = rows.find((m) => m.id === id);
    return row ? view(row) : null;
  },

  async create(locationId, input) {
    await delay();
    seed();
    const row: Row = {
      id: newId(),
      locationId,
      ...check(input),
      startedAt: null,
      finishedAt: null,
      status: 'PLANNED',
      version: 1,
      createdBy: ME,
      updatedBy: null,
    };
    rows.push(row);
    return view(row);
  },

  async update(id, expectedVersion, input) {
    await delay();
    return change(current(id, expectedVersion), check(input));
  },

  async remove(id) {
    await delay();
    const row = live(id);
    rows.splice(rows.indexOf(row), 1);
    // Its topics go with it.
    for (let i = itemRows.length - 1; i >= 0; i--) if (itemRows[i].meetingId === id) itemRows.splice(i, 1);
  },

  async start(id, expectedVersion) {
    await delay();
    const row = current(id, expectedVersion);
    if (row.status === 'IN_PROGRESS') throw new GraphQLRequestError('The meeting is already under way', 'BAD_REQUEST');
    return change(row, { startedAt: row.startedAt ?? now(), finishedAt: null, status: 'IN_PROGRESS' });
  },

  async finish(id, expectedVersion) {
    await delay();
    const row = current(id, expectedVersion);
    if (row.status !== 'IN_PROGRESS') throw new GraphQLRequestError('The meeting isn’t under way', 'BAD_REQUEST');
    return change(row, { finishedAt: now(), status: 'FINISHED' });
  },

  async getItem(id) {
    await delay();
    seed();
    const row = itemRows.find((i) => i.id === id);
    return row ? { ...row } : null;
  },

  async createItem(meetingId, input) {
    await delay();
    const meeting = live(meetingId);
    const { text, presenter } = checkItem(input);
    const who = presenter ?? person(ME_ID)!;
    const last = Math.max(0, ...itemsOf(meetingId).map((i) => i.position));
    const row: AgendaItem = {
      id: newItemId(),
      meetingId,
      locationId: meeting.locationId,
      text,
      presenter: who,
      presenterId: who.id,
      position: last + 1,
      version: 1,
      createdAt: now(),
      createdBy: personName(person(ME_ID)!),
      createdById: ME_ID,
      updatedAt: now(),
      updatedBy: null,
    };
    itemRows.push(row);
    return { ...row };
  },

  async updateItem(id, expectedVersion, input) {
    await delay();
    const row = liveItem(id);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This topic was changed by someone else. Reload it and try again.', 'CONFLICT');
    }
    const { text, presenter } = checkItem(input);
    Object.assign(row, {
      text,
      ...(presenter ? { presenter, presenterId: presenter.id } : {}),
      version: row.version + 1,
      updatedAt: now(),
      updatedBy: personName(person(ME_ID)!),
    });
    return { ...row };
  },

  async removeItem(id) {
    await delay();
    itemRows.splice(itemRows.indexOf(liveItem(id)), 1);
  },

  async reorderItems(meetingId, itemIds) {
    await delay();
    live(meetingId);
    const items = itemsOf(meetingId);
    const same =
      itemIds.length === items.length &&
      new Set(itemIds).size === items.length &&
      itemIds.every((id) => items.some((i) => i.id === id));
    if (!same) throw new GraphQLRequestError('List every topic of the meeting, once each', 'BAD_REQUEST');
    // Renumbers 1..n; only topics that moved change (and so get a new version).
    itemIds.forEach((id, index) => {
      const row = items.find((i) => i.id === id)!;
      if (row.position !== index + 1) Object.assign(row, { position: index + 1, version: row.version + 1 });
    });
  },
};
