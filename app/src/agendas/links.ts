import { toPlainText } from '@tally/core/markdown';

import { dateToDay, dayText, dayTitle, dayToDate, timeText } from '@/calendar/time';
import { statusLabel } from '@/equipment/types';
import { personName } from '@/oncall/types';
import { formatRange } from '@/reservations/time';
import { formatDay } from '@/tasks/dates';
import type { Asset } from '@/uploads/types';

import { MAX_TITLE } from './logic';
import type { AgendaItem, LinkedEvent, LinkedReservation, LinkIds } from './types';

// What a topic can link to: the API allows at most 10 of each, each once; notes and
// documents share their 10.
export const MAX_LINKS = 10;

export type LinkKind = 'event' | 'reservation' | 'task' | 'role' | 'equipment' | 'document' | 'note' | 'photo';

// In the order a topic shows them, photos last.
export const LINK_KINDS: { kind: LinkKind; label: string; plural: string; field: keyof LinkIds }[] = [
  { kind: 'event', label: 'Calendar item', plural: 'Calendar items', field: 'calendarEventIds' },
  { kind: 'reservation', label: 'Reservation', plural: 'Reservations', field: 'reservationIds' },
  { kind: 'task', label: 'Task', plural: 'Tasks', field: 'taskIds' },
  { kind: 'role', label: 'On-call role', plural: 'On-call roles', field: 'onCallRoleIds' },
  { kind: 'equipment', label: 'Equipment', plural: 'Equipment', field: 'equipmentIds' },
  { kind: 'document', label: 'Document', plural: 'Documents', field: 'documentIds' },
  { kind: 'note', label: 'Note', plural: 'Notes', field: 'noteIds' },
  { kind: 'photo', label: 'Photo', plural: 'Photos', field: 'photoAssetIds' },
];

export const kindLabel = (kind: LinkKind): string => LINK_KINDS.find((k) => k.kind === kind)!.label;

// What an item holds at most MAX_LINKS of: notes and documents count together.
export const limitNoun = (kind: LinkKind): string =>
  kind === 'note' || kind === 'document'
    ? 'notes and documents'
    : LINK_KINDS.find((k) => k.kind === kind)!.plural.toLowerCase();

export const linkField = (kind: LinkKind): keyof LinkIds => LINK_KINDS.find((k) => k.kind === kind)!.field;

export function emptyLinkIds(): LinkIds {
  return {
    taskIds: [],
    equipmentIds: [],
    onCallRoleIds: [],
    photoAssetIds: [],
    noteIds: [],
    documentIds: [],
    calendarEventIds: [],
    reservationIds: [],
  };
}

// Just the link lists of a topic (or of anything that carries them).
export function linkIdsOf(item: LinkIds): LinkIds {
  return {
    taskIds: [...item.taskIds],
    equipmentIds: [...item.equipmentIds],
    onCallRoleIds: [...item.onCallRoleIds],
    photoAssetIds: [...item.photoAssetIds],
    noteIds: [...item.noteIds],
    documentIds: [...item.documentIds],
    calendarEventIds: [...item.calendarEventIds],
    reservationIds: [...item.reservationIds],
  };
}

// A title for a topic made from a linked item: the item's name on one line, as long as a
// title may be, or the kind's name when it has none ("Photo" for every photo).
export function titleFromItem(kind: LinkKind, name?: string | null): string {
  const fallback = kindLabel(kind);
  const oneLine = (kind === 'photo' ? '' : (name ?? '')).replace(/\s+/g, ' ').trim();
  return oneLine.slice(0, MAX_TITLE).trim() || fallback;
}

// One linked item as a topic shows it.
export type LinkRow = {
  kind: LinkKind;
  id: string;
  title: string;
  // A second line ("Bob Brown · due Fri 21 Nov"); null for none.
  detail: string | null;
  // The photo itself, for a photo.
  asset: Asset | null;
  // The little that fits beside the title on a topic ("Bob B. · Fri"), where the detail doesn't.
  short?: string | null;
  // A finished task, shown struck through.
  done?: boolean;
  // When an event or reservation starts (Unix seconds), to put the soonest first.
  starts?: number;
};

// "Bob Brown" as "Bob B.", where there is little room. Free text ("Council engineer") stays whole.
export function shortName(p: { kind: string; name: string }): string {
  const words = p.name.trim().split(/\s+/);
  if (p.kind !== 'MEMBER' || words.length < 2) return personName(p) || 'A member';
  return `${words[0]} ${words[words.length - 1][0]}.`;
}

const dayOf = (unixSeconds: number) => dateToDay(new Date(unixSeconds * 1000));

// When an event is: "Thu 17 Dec, 7:30 pm – 9:30 pm", or an all-day one's day or days.
export function eventWhen(o: Omit<LinkedEvent, 'event'>, now: Date = new Date()): string {
  if (o.startTime !== null && o.endTime !== null) {
    return formatRange({ startTime: o.startTime, endTime: o.endTime }, now, true);
  }
  if (!o.startDate) return '';
  const today = dateToDay(now);
  const first = dayText(o.startDate, today);
  return o.endDate && o.endDate !== o.startDate ? `${first} – ${dayText(o.endDate, today)}` : first;
}

// "Today 7:30 pm": when something starts, in little room.
const startsText = (unixSeconds: number, now: Date) =>
  `${dayTitle(dayOf(unixSeconds), dateToDay(now))} ${timeText(unixSeconds)}`;

export const eventRow = (o: LinkedEvent, now: Date = new Date()): LinkRow => ({
  kind: 'event',
  id: o.event.id,
  title: o.event.title,
  detail: eventWhen(o, now) || null,
  short:
    o.startTime !== null ? startsText(o.startTime, now) : o.startDate ? dayTitle(o.startDate, dateToDay(now)) : null,
  starts: o.startTime ?? (o.startDate ? dayToDate(o.startDate).getTime() / 1000 : 0),
  asset: null,
});

export const reservationRow = (r: LinkedReservation, now: Date = new Date()): LinkRow => ({
  kind: 'reservation',
  id: r.id,
  title: r.equipment.map((e) => e.name).join(', ') || 'Deleted equipment',
  detail: [formatRange(r, now, true), r.reservedFor ? `for ${r.reservedFor}` : null].filter(Boolean).join(' · '),
  short: startsText(r.startTime, now),
  starts: r.startTime,
  asset: null,
});

export const rowKey = (kind: LinkKind, id: string) => `${kind}:${id}`;

export function taskRow(task: AgendaItem['tasks'][number], today?: string): LinkRow {
  const who = task.assignees.map((p) => personName(p) || 'A member').join(', ');
  const when = !task.open ? 'done' : task.dueDate ? `due ${formatDay(task.dueDate, today)}` : null;
  return {
    kind: 'task',
    id: task.id,
    title: task.title,
    detail: [who, when].filter(Boolean).join(' · ') || null,
    short:
      [
        task.assignees.length > 0
          ? `${shortName(task.assignees[0])}${task.assignees.length > 1 ? ` +${task.assignees.length - 1}` : ''}`
          : null,
        task.open && task.dueDate ? formatDay(task.dueDate, today) : null,
      ]
        .filter(Boolean)
        .join(' · ') || null,
    done: !task.open,
    asset: null,
  };
}

export const equipmentRow = (e: AgendaItem['equipment'][number]): LinkRow => ({
  kind: 'equipment',
  id: e.id,
  title: e.name,
  detail: statusLabel(e.status),
  // In service is how it should be, so it goes without saying.
  short: e.status === 'IN_SERVICE' ? null : statusLabel(e.status),
  asset: null,
});

export const roleRow = (r: AgendaItem['onCallRoles'][number]): LinkRow => ({
  kind: 'role',
  id: r.id,
  title: r.name,
  detail: r.primary ? personName(r.primary) || 'A member' : 'Nobody on call',
  short: r.primary ? shortName(r.primary) : 'Nobody',
  asset: null,
});

export const noteRow = (n: { id: string; title: string }): LinkRow => ({
  kind: 'note',
  id: n.id,
  title: n.title,
  detail: null,
  asset: null,
});

export const documentRow = (d: { id: string; title: string; kind: 'NOTE' | 'PDF' }): LinkRow => ({
  kind: 'document',
  id: d.id,
  title: d.title,
  detail: d.kind === 'PDF' ? 'PDF' : null,
  asset: null,
});

export const photoRow = (asset: Asset): LinkRow => ({
  kind: 'photo',
  id: asset.id,
  title: 'Photo',
  detail: null,
  asset,
});

// The links being edited: every ID the topic stores, plus how to show the ones that still
// exist. An ID with no row names something deleted since: it stays (and is saved back) but
// isn't shown.
export type LinkState = { ids: LinkIds; rows: Record<string, LinkRow> };

export function linkState(
  item: LinkIds &
    Pick<
      AgendaItem,
      'tasks' | 'equipment' | 'onCallRoles' | 'photos' | 'notes' | 'documents' | 'calendarEvents' | 'reservations'
    >,
): LinkState {
  const rows: Record<string, LinkRow> = {};
  const all = [
    ...item.tasks.map((t) => taskRow(t)),
    ...item.equipment.map(equipmentRow),
    ...item.onCallRoles.map(roleRow),
    ...item.photos.map(photoRow),
    ...item.notes.map(noteRow),
    ...item.documents.map(documentRow),
    ...item.calendarEvents.map((e) => eventRow(e)),
    ...item.reservations.map((r) => reservationRow(r)),
  ];
  for (const row of all) rows[rowKey(row.kind, row.id)] = row;
  return { ids: linkIdsOf(item), rows };
}

// The rows to show: events and reservations together, soonest first, then each other kind in
// LINK_KINDS order, in its stored order.
export function shownRows(state: LinkState): LinkRow[] {
  const rows = LINK_KINDS.flatMap(({ kind, field }) =>
    state.ids[field].flatMap((id) => {
      const row = state.rows[rowKey(kind, id)];
      return row ? [row] : [];
    }),
  );
  const timed = (r: LinkRow) => r.kind === 'event' || r.kind === 'reservation';
  return [...rows.filter(timed).sort((a, b) => (a.starts ?? 0) - (b.starts ?? 0)), ...rows.filter((r) => !timed(r))];
}

// A name for a topic that is only these: the one thing's own name, or what kinds of thing
// they are ("Calendar items and tasks").
export function nameFor(rows: LinkRow[]): string {
  if (rows.length === 1) return titleFromItem(rows[0].kind, rows[0].title);
  const kinds = LINK_KINDS.filter(({ kind }) => rows.some((r) => r.kind === kind));
  const names = kinds.map(({ plural }, i) => (i === 0 ? plural : plural.charAt(0).toLowerCase() + plural.slice(1)));
  const last = names.pop() ?? '';
  return names.length > 0 ? `${names.join(', ')} and ${last}` : last;
}

// `nameFor` as a topic's text, which is Markdown: a name like "*Draft* roster" shows as typed.
export function textForRows(rows: LinkRow[]): string {
  const name = nameFor(rows);
  return toPlainText(name) === name && !/^\s*(#|>|[-*] |\d+\. |```)/.test(name)
    ? name
    : name.replace(/[*_`~[\]#>\-\\]/g, '\\$&');
}

// How many more of `kind` may be linked. Links to deleted items count: the API counts them.
export function remainingFor(state: LinkState, kind: LinkKind): number {
  return Math.max(0, MAX_LINKS - countFor(state.ids, kind));
}

// How many links count towards `kind`'s limit: notes and documents count together.
function countFor(ids: LinkIds, kind: LinkKind): number {
  return kind === 'note' || kind === 'document'
    ? ids.noteIds.length + ids.documentIds.length
    : ids[linkField(kind)].length;
}

// The IDs of `kind` linked already, deleted items' included.
export const linkedIds = (state: LinkState, kind: LinkKind): string[] => state.ids[linkField(kind)];

// Adds rows that aren't linked yet, each once, up to the limit.
export function withRows(state: LinkState, add: LinkRow[]): LinkState {
  let next = state;
  for (const row of add) {
    const field = linkField(row.kind);
    if (next.ids[field].includes(row.id) || countFor(next.ids, row.kind) >= MAX_LINKS) continue;
    next = {
      ids: { ...next.ids, [field]: [...next.ids[field], row.id] },
      rows: { ...next.rows, [rowKey(row.kind, row.id)]: row },
    };
  }
  return next;
}

export function withoutRow(state: LinkState, kind: LinkKind, id: string): LinkState {
  const field = linkField(kind);
  const { [rowKey(kind, id)]: _gone, ...rows } = state.rows;
  return { ids: { ...state.ids, [field]: state.ids[field].filter((i) => i !== id) }, rows };
}

// What to send with a save: only the lists that differ from what the topic had, so one nobody
// touched stays as it is (deleted items' IDs included).
export function changedLinks(state: LinkState, saved: LinkIds): Partial<LinkIds> {
  const out: Partial<LinkIds> = {};
  for (const { field } of LINK_KINDS) {
    const now = state.ids[field];
    const was = saved[field];
    if (now.length !== was.length || now.some((id, i) => id !== was[i])) out[field] = now;
  }
  return out;
}

export const linkCount = (item: LinkIds): number =>
  LINK_KINDS.reduce((total, { field }) => total + item[field].length, 0);
