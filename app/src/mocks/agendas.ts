import { MAX_LINKS } from '@tally/core/meetings';
import { GraphQLRequestError } from '@/api/graphql';
import type {
  AgendaItem,
  AgendaItemInput,
  AgendaItemPatch,
  AgendaItemSummary,
  LinkedEvent,
  LinkIds,
  Meeting,
  MeetingDetail,
  MeetingInput,
  MeetingsApi,
} from '@/agendas/types';
import { eventWhen, reservationRow } from '@/agendas/links';
import { timesProblem } from '@/agendas/logic';
import type { OnCallPerson } from '@/oncall/types';

import { mockCalendarApi } from './calendar';
import { checkPhotoAssetIds, mockAttachedPhotos } from './attachments';
import { mockCheckParties, mockMember, mockResolve } from './parties';
import { mockEquipmentApi, mockEquipmentIdByName } from './equipment';
import { checkDocumentIds, mockLinkedDocuments } from './linkeddocuments';
import { checkNoteIds, mockLinkedNotes } from './linkednotes';
import { mockNoteIdByTitle } from './notes';
import { mockOnCallApi, mockRoleIdByName } from './oncall';
import { mockReservationsApi } from './reservations';
import { mockTaskIdByTitle, mockTasksApi } from './tasks';
import { mockUnits } from './units';

// An in-memory stand-in for the Agendas API, used with EXPO_PUBLIC_MOCK_AUTH=1. It
// follows the server's rules, so the screens can
// be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';
// The signed-in mock member, who is the presenter of a topic added without saying whose it is.
const ME_ID = 'mock-me';

let nextId = 1;
const newId = () => `mock-meeting-${nextId++}`;

// A meeting as stored: its topics are kept apart and added on the way out.
type Row = Omit<Meeting, 'items'>;
const rows: Row[] = [];
// A topic as stored: its linked items are looked up when it is read.
type ItemRow = Omit<
  AgendaItem,
  'tasks' | 'equipment' | 'onCallRoles' | 'photos' | 'notes' | 'documents' | 'calendarEvents' | 'reservations'
>;
const itemRows: ItemRow[] = [];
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
  const topic = (text: string, presenter: string, createdBy: string, extra: Partial<ItemRow> = {}) =>
    itemRows.push({
      id: newItemId(),
      meetingId: first,
      locationId: 'kiama',
      text,
      presenter: person(presenter),
      presenterId: presenter,
      position: itemRows.filter((i) => i.meetingId === first).length + 1,
      ...NO_LINKS,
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
    {
      taskIds: [mockTaskIdByTitle('Book vehicle service')],
      equipmentIds: [mockEquipmentIdByName('KMA45')],
      photoAssetIds: ['mock-asset-seed-mock-photo-1', 'mock-asset-seed-mock-photo-2'],
    },
  );
  topic('On-call roster for December', ME_ID, ME_ID, {
    onCallRoleIds: [mockRoleIdByName('Duty Officer')],
    noteIds: [mockNoteIdByTitle('Radio channels')],
  });
  topic('Storeroom clean-up', 'm2', 'm1', { photoAssetIds: ['mock-asset-seed-mock-photo-3'] });
}

// Puts a calendar item and a reservation on the last of those topics, once: their IDs come
// from APIs that answer later.
let linked: Promise<void> | null = null;
async function linkComingUp() {
  const item = itemRows[2];
  const [events, reservations] = await Promise.all([
    mockCalendarApi.occurrences('kiama', now(), now() + 60 * 86400),
    mockReservationsApi.list('kiama', now()),
  ]);
  item.calendarEventIds = events.slice(0, 1).map((o) => o.event.id);
  item.reservationIds = reservations.slice(0, 1).map((r) => r.id);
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

// A member by person ID (you are `mock-me`; others are the mock contacts).
function person(id: string): OnCallPerson | null {
  return mockMember(id);
}

function personName(p: OnCallPerson): string {
  return p.name;
}

const NO_LINKS: LinkIds = {
  taskIds: [],
  equipmentIds: [],
  onCallRoleIds: [],
  photoAssetIds: [],
  noteIds: [],
  documentIds: [],
  calendarEventIds: [],
  reservationIds: [],
};

const summary = (i: ItemRow): AgendaItemSummary => ({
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
  taskIds: i.taskIds,
  equipmentIds: i.equipmentIds,
  onCallRoleIds: i.onCallRoleIds,
  photoAssetIds: i.photoAssetIds,
  noteIds: i.noteIds,
  documentIds: i.documentIds,
  calendarEventIds: i.calendarEventIds,
  reservationIds: i.reservationIds,
});

// The meeting's live topics, in order.
function itemsOf(meetingId: string): ItemRow[] {
  return itemRows.filter((i) => i.meetingId === meetingId).sort((a, b) => a.position - b.position);
}

function view(row: Row): Meeting {
  return { ...row, items: itemsOf(row.id).map(summary) };
}

// With every topic whole, as the meeting's own screen reads it.
async function detail(row: Row): Promise<MeetingDetail> {
  return { ...row, items: await Promise.all(itemsOf(row.id).map(present)) };
}

function change(row: Row, fields: Partial<Row>) {
  Object.assign(row, fields, { version: row.version + 1, updatedBy: ME });
}

function liveItem(id: string): ItemRow {
  seed();
  const row = itemRows.find((i) => i.id === id);
  if (!row) throw new GraphQLRequestError('Agenda item not found', 'NOT_FOUND');
  return row;
}

// An item needs some text or at least one link, as the API requires.
function checkItem(input: AgendaItemInput, links: LinkIds) {
  // Kept as written, but for one with nothing in it.
  const text = input.text.trim() ? input.text : '';
  const linked = Object.values(links).some((ids) => ids.length > 0);
  if (!text && !linked) throw new GraphQLRequestError('A topic needs some text or a link', 'BAD_REQUEST');
  if (text.length > 20000) throw new GraphQLRequestError('The text is too long', 'BAD_REQUEST');
  if (input.presenter) mockCheckParties([input.presenter], [], 1, '');
  // Undefined when left out, null for nobody.
  const presenter = input.presenter ? mockResolve(input.presenter) : input.presenter;
  return { text, presenter };
}

// An event as a topic lists it: the first time it's on that ends after the meeting starts.
async function eventFor(id: string, locationId: string, meetingId: string): Promise<LinkedEvent | null> {
  const from = rows.find((m) => m.id === meetingId)?.startsAt ?? now();
  const event = await mockCalendarApi.get(id);
  if (!event) return null;
  const [next] = (await mockCalendarApi.occurrences(locationId, from, from + 60 * 86400)).filter(
    (o) => o.event.id === id,
  );
  const { startTime, endTime, startDate, endDate } = next ?? event;
  return { startTime, endTime, startDate, endDate, event: { id, title: event.title } };
}

// A topic with its linked items looked up from the other mock apps, the way the API lists
// them: in the stored order, those deleted since left out.
async function present(row: ItemRow): Promise<AgendaItem> {
  const [tasks, equipment, roles, events, reservations] = await Promise.all([
    Promise.all(row.taskIds.map((id) => mockTasksApi.task(id))),
    Promise.all(row.equipmentIds.map((id) => mockEquipmentApi.get(id))),
    Promise.all(row.onCallRoleIds.map((id) => mockOnCallApi.role(id))),
    Promise.all(row.calendarEventIds.map((id) => eventFor(id, row.locationId, row.meetingId))),
    Promise.all(row.reservationIds.map((id) => mockReservationsApi.get(id))),
  ]);
  return {
    ...row,
    tasks: tasks.flatMap((t) =>
      t ? [{ id: t.id, title: t.title, open: t.open, dueDate: t.dueDate, assignees: t.assignees }] : [],
    ),
    equipment: equipment.flatMap((e) => (e ? [{ id: e.id, name: e.name, status: e.status }] : [])),
    onCallRoles: roles.flatMap((r) => (r ? [{ id: r.id, name: r.name, primary: r.primary }] : [])),
    photos: mockAttachedPhotos(row.photoAssetIds),
    notes: mockLinkedNotes(row.noteIds),
    documents: mockLinkedDocuments(row.documentIds),
    calendarEvents: events.flatMap((e) => (e ? [e] : [])),
    reservations: reservations.flatMap((r) =>
      r
        ? [
            {
              id: r.id,
              startTime: r.startTime,
              endTime: r.endTime,
              reservedFor: r.reservedFor,
              equipment: r.equipment.map(({ name }) => ({ name })),
            },
          ]
        : [],
    ),
  };
}

// Checks the link lists of a create or update the way the API does:
// at most 10 of each, each once, new ones live at the meeting's unit; ones already linked may
// stay. A list left out is unchanged (`current`).
async function checkLinks(input: Partial<LinkIds>, current: LinkIds, locationId: string): Promise<LinkIds> {
  const dupes = (ids: string[], what: string) => {
    if (ids.length > MAX_LINKS)
      throw new GraphQLRequestError(`At most ${MAX_LINKS} ${what} can be linked`, 'BAD_REQUEST');
    if (new Set(ids).size !== ids.length)
      throw new GraphQLRequestError(`The same ${what.slice(0, -1)} is linked twice`, 'BAD_REQUEST');
  };
  const live = async (
    ids: string[] | undefined,
    was: string[],
    what: string,
    found: (id: string) => Promise<boolean>,
  ) => {
    if (!ids) return was;
    dupes(ids, what);
    for (const id of ids) {
      if (!was.includes(id) && !(await found(id))) {
        throw new GraphQLRequestError(`${what.slice(0, -1)} with ID ${id} missing`, 'BAD_REQUEST');
      }
    }
    return ids;
  };
  return {
    taskIds: await live(input.taskIds, current.taskIds, 'tasks', async (id) => {
      const t = await mockTasksApi.task(id);
      return !!t && t.locationId === locationId;
    }),
    equipmentIds: await live(input.equipmentIds, current.equipmentIds, 'equipment', async (id) => {
      const e = await mockEquipmentApi.get(id);
      return !!e && e.locationId === locationId;
    }),
    onCallRoleIds: await live(input.onCallRoleIds, current.onCallRoleIds, 'on-call roles', async (id) => {
      const r = await mockOnCallApi.role(id);
      return !!r && r.locationId === locationId;
    }),
    photoAssetIds: checkPhotoAssetIds(input.photoAssetIds, current.photoAssetIds) ?? current.photoAssetIds,
    noteIds: checkNoteIds(input.noteIds, current.noteIds, locationId) ?? current.noteIds,
    documentIds:
      checkDocumentIds(input.documentIds, current.documentIds, locationId, (input.noteIds ?? current.noteIds).length) ??
      current.documentIds,
    calendarEventIds: await live(input.calendarEventIds, current.calendarEventIds, 'calendar events', async (id) => {
      const e = await mockCalendarApi.get(id);
      return !!e && e.locationId === locationId;
    }),
    reservationIds: await live(input.reservationIds, current.reservationIds, 'reservations', async (id) => {
      const r = await mockReservationsApi.get(id);
      return !!r && r.locationId === locationId;
    }),
  };
}

// Changes the fields given (partial update: left out means unchanged), the way the API's
// updateAgendaItem does.
async function patchItem(id: string, expectedVersion: number, input: AgendaItemPatch): Promise<AgendaItem> {
  await delay();
  const row = liveItem(id);
  if (row.version !== expectedVersion) {
    throw new GraphQLRequestError('This topic was changed by someone else. Reload it and try again.', 'CONFLICT');
  }
  const links = await checkLinks(input, row, row.locationId);
  const { text, presenter } = checkItem({ text: input.text ?? row.text, presenter: input.presenter }, links);
  Object.assign(row, {
    text,
    ...links,
    ...(presenter !== undefined ? { presenter, presenterId: presenter?.kind === 'MEMBER' ? presenter.id : null } : {}),
    version: row.version + 1,
    updatedAt: now(),
    updatedBy: personName(person(ME_ID)!),
  });
  return present(row);
}

const DAY_FORMAT = new Intl.DateTimeFormat('en-AU', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

// The minutes as the API writes them (api/src/agendas.rs): title, unit and date, then each
// topic in order as a bullet: its text, and its links nested under it.
async function minutesOf(row: Row): Promise<string> {
  const unit = mockUnits.find((u) => u.id === row.locationId)?.name ?? row.locationId;
  const topics = await Promise.all(itemsOf(row.id).map(present));
  const lines: string[] = [`# ${row.title}`, '', `${unit} · ${DAY_FORMAT.format(new Date(row.startsAt * 1000))}`];
  if (row.description) lines.push('', row.description);
  const links = (t: AgendaItem) => [
    ...t.calendarEvents.map((k) => `- Event: ${k.event.title} — ${eventWhen(k)}`),
    ...t.reservations.map((k) => {
      const row = reservationRow(k);
      return `- Reservation: ${row.title} — ${row.detail}`;
    }),
    ...t.tasks.map((k) => {
      const who = k.assignees.map((a) => a.name).join(', ');
      return `- Task: ${[k.title, who, k.dueDate ? `due ${k.dueDate}` : ''].filter(Boolean).join(' — ')}${k.open ? '' : ' (done)'}`;
    }),
    ...t.onCallRoles.map((k) => `- On call: ${k.name}${k.primary ? ` — ${personName(k.primary)}` : ''}`),
    ...t.equipment.map((k) => `- Equipment: ${k.name}${k.status === 'IN_SERVICE' ? '' : ` — ${k.status}`}`),
    ...[...t.notes, ...t.documents].map((k) => `- Document: ${k.title}`),
    ...(t.photos.length === 1 ? ['- 1 photo – view it in the Tally photos app'] : []),
    ...(t.photos.length > 1 ? [`- ${t.photos.length} photos – view them in the Tally photos app`] : []),
  ];
  if (topics.length) lines.push('');
  for (const t of topics) {
    const text = t.text.trim().replace(/^#{1,6} +(.+)$/gm, '**$1**') || 'Untitled';
    // Everything after the first line is inside the bullet.
    const [first, ...rest] = [...text.split('\n'), ...links(t)];
    lines.push(`- ${first}`, ...rest.map((l) => l && `  ${l}`));
  }
  return `${lines.join('\n')}\n`;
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
    await (linked ??= linkComingUp());
    const row = rows.find((m) => m.id === id);
    return row ? detail(row) : null;
  },

  async minutes(id) {
    await delay();
    seed();
    const row = rows.find((m) => m.id === id);
    if (!row) return null;
    const { locationId, title, startsAt, status } = row;
    return { id, locationId, title, startsAt, status, minutes: await minutesOf(row) };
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
    const row = current(id, expectedVersion);
    if (
      (input.startedAt !== undefined && row.startedAt === null) ||
      (input.finishedAt !== undefined && row.finishedAt === null)
    ) {
      throw new GraphQLRequestError('This meeting hasn’t got that far yet', 'BAD_REQUEST');
    }
    const problem = timesProblem(row, input);
    if (problem) throw new GraphQLRequestError(problem, 'BAD_REQUEST');
    change(row, {
      ...check(input),
      startedAt: input.startedAt ?? row.startedAt,
      finishedAt: input.finishedAt ?? row.finishedAt,
    });
    return view(row);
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
    change(row, { startedAt: row.startedAt ?? now(), finishedAt: null, status: 'IN_PROGRESS' });
    return detail(row);
  },

  async finish(id, expectedVersion) {
    await delay();
    const row = current(id, expectedVersion);
    if (row.status !== 'IN_PROGRESS') throw new GraphQLRequestError('The meeting isn’t under way', 'BAD_REQUEST');
    change(row, { finishedAt: now(), status: 'FINISHED' });
    return detail(row);
  },

  async getItem(id) {
    await delay();
    seed();
    const row = itemRows.find((i) => i.id === id);
    return row ? present(row) : null;
  },

  async createItem(meetingId, input) {
    await delay();
    const meeting = live(meetingId);
    const links = await checkLinks(input, NO_LINKS, meeting.locationId);
    const { text, presenter } = checkItem(input, links);
    const who = presenter === undefined ? person(ME_ID)! : presenter;
    const last = Math.max(0, ...itemsOf(meetingId).map((i) => i.position));
    const row: ItemRow = {
      id: newItemId(),
      meetingId,
      locationId: meeting.locationId,
      text,
      presenter: who,
      presenterId: who?.kind === 'MEMBER' ? who.id : null,
      position: last + 1,
      ...links,
      version: 1,
      createdAt: now(),
      createdBy: personName(person(ME_ID)!),
      createdById: ME_ID,
      updatedAt: now(),
      updatedBy: null,
    };
    itemRows.push(row);
    return present(row);
  },

  async updateItem(id, expectedVersion, input) {
    return patchItem(id, expectedVersion, input);
  },

  patchItem: (id, expectedVersion, patch) => patchItem(id, expectedVersion, patch),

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
    return Promise.all(itemIds.map((id) => present(liveItem(id))));
  },
};
