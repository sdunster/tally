import type { LinkedDocument } from '@/linkeddocuments/types';
import type { LinkedNote } from '@/linkednotes/types';
import type { Party } from '@/parties/types';

// Mirrors the API's Calendar GraphQL types. Timestamps
// are Unix seconds; dates are `YYYY-MM-DD` with no time zone.

export type CalendarLocation = { id: string; name: string };

export type CalendarColor =
  'RED' | 'ORANGE' | 'YELLOW' | 'GREEN' | 'TEAL' | 'BLUE' | 'INDIGO' | 'PURPLE' | 'PINK' | 'GREY';

export type Calendar = { id: string; name: string; color: CalendarColor };

export type EventRepeat = 'DAILY' | 'WEEKLY';

export type CalendarEvent = {
  id: string;
  locationId: string;
  title: string;
  // Plain text; empty when there is none.
  description: string;
  allDay: boolean;
  // A timed event's first occurrence; null when all day.
  startTime: number | null;
  endTime: number | null;
  // An all-day event's first and last date, inclusive; null when timed.
  startDate: string | null;
  endDate: string | null;
  // Null for a one-off event.
  repeat: EventRepeat | null;
  // The last date an occurrence may start on; null when it repeats forever.
  repeatUntil: string | null;
  // Null when in no calendar (or its calendar was deleted).
  calendarId: string | null;
  // Linked notes of the unit, in order, by title; ones deleted since are left out of `notes`
  // but stay in `noteIds`. They belong to the event, so to every occurrence of a repeating one.
  notes: LinkedNote[];
  noteIds: string[];
  // The documents (beta) it links, like `notes`.
  documents: LinkedDocument[];
  documentIds: string[];
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
};

// One occurrence of an event (the event itself, or one of its repeats), with its own
// times or dates.
export type CalendarOccurrence = {
  startTime: number | null;
  endTime: number | null;
  startDate: string | null;
  endDate: string | null;
  event: CalendarEvent;
};

// An equipment reservation, as far as the calendar shows it.
export type CalendarReservation = {
  id: string;
  startTime: number;
  endTime: number;
  reservedFor: string;
  reservedForParties: Party[];
  reservedForViewer: boolean;
  equipment: { id: string; name: string }[];
};

export type EventTiming =
  { allDay: false; startTime: number; endTime: number } | { allDay: true; startDate: string; endDate: string };

export type EventInput = EventTiming & {
  title: string;
  description: string;
  calendarId: string | null;
  repeat: EventRepeat | null;
  repeatUntil: string | null;
  // Replaces the linked notes, in order ([] for none). Left out, they stay as they are.
  noteIds?: string[];
  documentIds?: string[];
};

export type CalendarApi = {
  // The unit's calendars, by name.
  calendars(locationId: string): Promise<Calendar[]>;
  // Every occurrence overlapping [from, to), by start. All-day ones may be a day either
  // side: they overlap it somewhere in the world.
  occurrences(locationId: string, from: number, to: number): Promise<CalendarOccurrence[]>;
  // Equipment reservations overlapping [from, to).
  reservations(locationId: string, from: number, to: number): Promise<CalendarReservation[]>;
  get(id: string): Promise<CalendarEvent | null>;
  create(locationId: string, input: EventInput): Promise<CalendarEvent>;
  update(id: string, expectedVersion: number, input: EventInput): Promise<CalendarEvent>;
  remove(id: string): Promise<void>;
  createCalendar(locationId: string, name: string, color: CalendarColor): Promise<Calendar>;
  updateCalendar(id: string, name: string, color: CalendarColor): Promise<Calendar>;
  deleteCalendar(id: string): Promise<void>;
};
