import { GraphQLRequestError } from '@/api/graphql';
import { addDays, dateToDay, dayToDate, eventProblem } from '@/calendar/time';
import type {
  Calendar,
  CalendarApi,
  CalendarColor,
  CalendarEvent,
  CalendarOccurrence,
  EventInput,
} from '@/calendar/types';

import { checkDocumentIds, mockLinkedDocuments } from './linkeddocuments';
import { checkNoteIds, mockLinkedNotes } from './linkednotes';
import { mockNoteIdByTitle } from './notes';
import { mockReservationsApi } from './reservations';

// An in-memory stand-in for the Calendar API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the server's rules, except that
// repeats are worked out in the device's time zone rather than Sydney's. Reservations
// come from the mock Reservations API. State lasts until the app reloads.

const ME_EMAIL = 'alex.morgan@example.com';

let nextId = 1;
const newId = (kind: string) => `mock-${kind}-${nextId++}`;

type CalendarRow = Calendar & { locationId: string };
const calendars: CalendarRow[] = [];
// An event as stored: its linked notes are looked up when it is read, so one deleted since
// drops out, as on the server.
type EventRow = Omit<CalendarEvent, 'notes' | 'documents'>;
type RowOccurrence = Omit<CalendarOccurrence, 'event'> & { event: EventRow };
const events: EventRow[] = [];

const presentEvent = (e: EventRow): CalendarEvent => ({
  ...e,
  notes: mockLinkedNotes(e.noteIds),
  documents: mockLinkedDocuments(e.documentIds),
});

const delay = () => new Promise((r) => setTimeout(r, 150));
let seeded = false;

// A few calendars and events at Kiama, around today.
function seed() {
  if (seeded) return;
  seeded = true;
  const calendar = (name: string, color: CalendarColor) => {
    const row = { id: newId('calendar'), locationId: 'kiama', name, color };
    calendars.push(row);
    return row.id;
  };
  const training = calendar('Training', 'BLUE');
  const community = calendar('Community', 'GREEN');
  const admin = calendar('Unit admin', 'PURPLE');

  const today = dateToDay(new Date());
  const at = (days: number, hours: number, minutes = 0) => {
    const d = dayToDate(addDays(today, days));
    d.setHours(hours, minutes);
    return Math.floor(d.getTime() / 1000);
  };
  // The next Thursday (or today, if it is one).
  const thursday = (4 - dayToDate(today).getDay() + 7) % 7;
  const add = (event: Partial<EventRow> & Pick<EventRow, 'title'>) =>
    events.push({
      id: newId('event'),
      locationId: 'kiama',
      description: '',
      allDay: false,
      startTime: null,
      endTime: null,
      startDate: null,
      endDate: null,
      repeat: null,
      repeatUntil: null,
      calendarId: null,
      noteIds: [],
      documentIds: [],
      version: 1,
      createdBy: 'sam.lee@example.com',
      updatedBy: null,
      ...event,
    });

  add({
    title: 'Training night',
    description: 'Gear check at 7:15. Bring your PPE.',
    calendarId: training,
    startTime: at(thursday - 14, 19, 30),
    endTime: at(thursday - 14, 21, 30),
    repeat: 'WEEKLY',
  });
  add({
    title: 'Chainsaw refresher',
    calendarId: training,
    startTime: at(5, 9),
    endTime: at(5, 15),
  });
  add({
    title: 'Community open day',
    calendarId: community,
    allDay: true,
    startDate: addDays(today, 8),
    endDate: addDays(today, 9),
  });
  add({
    title: 'Unit meeting',
    calendarId: admin,
    startTime: at(2, 18),
    endTime: at(2, 19),
  });
  add({
    title: 'Radio check',
    description: 'Check in on the unit channel.',
    startTime: at(0, 8),
    endTime: at(0, 8, 15),
    repeat: 'DAILY',
    repeatUntil: addDays(today, 6),
    noteIds: [mockNoteIdByTitle('Radio channels')],
  });
  add({
    title: 'Hall booked',
    allDay: true,
    startDate: addDays(today, -1),
    endDate: addDays(today, -1),
  });
}

function nthOccurrence(e: EventRow, n: number): RowOccurrence {
  const step = n * (e.repeat === 'WEEKLY' ? 7 : 1);
  if (e.allDay && e.startDate && e.endDate) {
    return {
      startTime: null,
      endTime: null,
      startDate: addDays(e.startDate, step),
      endDate: addDays(e.endDate, step),
      event: e,
    };
  }
  const start = new Date((e.startTime ?? 0) * 1000);
  start.setDate(start.getDate() + step);
  const startTime = Math.floor(start.getTime() / 1000);
  return {
    startTime,
    endTime: startTime + ((e.endTime ?? 0) - (e.startTime ?? 0)),
    startDate: null,
    endDate: null,
    event: e,
  };
}

function span(o: RowOccurrence): [number, number] {
  if (o.startDate && o.endDate) {
    return [dayToDate(o.startDate).getTime() / 1000, dayToDate(addDays(o.endDate, 1)).getTime() / 1000];
  }
  return [o.startTime ?? 0, o.endTime ?? 0];
}

function firstDay(o: RowOccurrence): string {
  return o.startDate ?? dateToDay(new Date((o.startTime ?? 0) * 1000));
}

function occurrencesIn(e: EventRow, from: number, to: number): RowOccurrence[] {
  const out: RowOccurrence[] = [];
  const count = e.repeat ? 2000 : 1;
  for (let n = 0; n < count; n++) {
    const o = nthOccurrence(e, n);
    if (e.repeatUntil && firstDay(o) > e.repeatUntil) break;
    const [s, end] = span(o);
    if (s >= to) break;
    if (end > from) out.push(o);
  }
  return out;
}

function findEvent(eventId: string): EventRow {
  const e = events.find((x) => x.id === eventId);
  if (!e) throw new GraphQLRequestError(`Calendar event with ID ${eventId} missing`, 'NOT_FOUND');
  return e;
}

function findCalendar(calendarId: string): CalendarRow {
  const c = calendars.find((x) => x.id === calendarId);
  if (!c) throw new GraphQLRequestError(`Calendar with ID ${calendarId} missing`, 'NOT_FOUND');
  return c;
}

// Everything but the notes, which are checked against the event's unit by the caller.
function fields(
  input: EventInput,
): Omit<EventRow, 'id' | 'locationId' | 'noteIds' | 'documentIds' | 'version' | 'createdBy' | 'updatedBy'> {
  const problem = eventProblem(input);
  if (problem) throw new GraphQLRequestError(problem, 'BAD_REQUEST');
  if (input.calendarId) findCalendar(input.calendarId);
  return {
    title: input.title.trim(),
    description: input.description.trim(),
    allDay: input.allDay,
    startTime: input.allDay ? null : input.startTime,
    endTime: input.allDay ? null : input.endTime,
    startDate: input.allDay ? input.startDate : null,
    endDate: input.allDay ? input.endDate : null,
    repeat: input.repeat,
    repeatUntil: input.repeat ? input.repeatUntil : null,
    calendarId: input.calendarId,
  };
}

const present = ({ locationId: _, ...c }: CalendarRow): Calendar => c;

export const mockCalendarApi: CalendarApi = {
  async calendars(locationId) {
    seed();
    await delay();
    return calendars
      .filter((c) => c.locationId === locationId)
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .map(present);
  },
  async occurrences(locationId, from, to) {
    seed();
    await delay();
    return (
      events
        .filter((e) => e.locationId === locationId)
        .flatMap((e) => occurrencesIn(e, from, to))
        .sort((a, b) => span(a)[0] - span(b)[0])
        // A repeating event's occurrences all carry the event's own links.
        .map((o) => ({ ...o, event: presentEvent(o.event) }))
    );
  },
  async reservations(locationId, from, to) {
    const list = await mockReservationsApi.list(locationId);
    return list
      .filter((r) => r.endTime > from && r.startTime < to)
      .map((r) => ({
        id: r.id,
        startTime: r.startTime,
        endTime: r.endTime,
        reservedFor: r.reservedFor,
        reservedForParties: r.reservedForParties,
        reservedForViewer: r.reservedForViewer,
        equipment: r.equipment.map(({ id, name }) => ({ id, name })),
      }));
  },
  async get(eventId) {
    seed();
    await delay();
    const event = events.find((e) => e.id === eventId);
    return event ? presentEvent(event) : null;
  },
  async create(locationId, input) {
    seed();
    await delay();
    const event: EventRow = {
      id: newId('event'),
      locationId,
      ...fields(input),
      noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
      documentIds: checkDocumentIds(input.documentIds, [], locationId, input.noteIds?.length ?? 0) ?? [],
      version: 1,
      createdBy: ME_EMAIL,
      updatedBy: null,
    };
    events.push(event);
    return presentEvent(event);
  },
  async update(eventId, expectedVersion, input) {
    await delay();
    const event = findEvent(eventId);
    if (event.version !== expectedVersion) {
      throw new GraphQLRequestError('This event was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    Object.assign(event, fields(input), {
      noteIds: checkNoteIds(input.noteIds, event.noteIds, event.locationId) ?? event.noteIds,
      documentIds:
        checkDocumentIds(
          input.documentIds,
          event.documentIds,
          event.locationId,
          (input.noteIds ?? event.noteIds).length,
        ) ?? event.documentIds,
      version: event.version + 1,
      updatedBy: ME_EMAIL,
    });
    return presentEvent(event);
  },
  async remove(eventId) {
    await delay();
    events.splice(events.indexOf(findEvent(eventId)), 1);
  },
  async createCalendar(locationId, name, color) {
    seed();
    await delay();
    if (!name.trim()) throw new GraphQLRequestError('A calendar needs a name', 'BAD_REQUEST');
    const row = { id: newId('calendar'), locationId, name: name.trim(), color };
    calendars.push(row);
    return present(row);
  },
  async updateCalendar(calendarId, name, color) {
    await delay();
    if (!name.trim()) throw new GraphQLRequestError('A calendar needs a name', 'BAD_REQUEST');
    const row = findCalendar(calendarId);
    Object.assign(row, { name: name.trim(), color });
    return present(row);
  },
  async deleteCalendar(calendarId) {
    await delay();
    calendars.splice(calendars.indexOf(findCalendar(calendarId)), 1);
    // Its events stay, in no calendar.
    for (const e of events) if (e.calendarId === calendarId) e.calendarId = null;
  },
};
