import type { GraphQLRequest } from '@/api/graphql';

import type {
  Calendar,
  CalendarApi,
  CalendarEvent,
  CalendarLocation,
  CalendarOccurrence,
  CalendarReservation,
  EventInput,
} from './types';

const EVENT = `
  id locationId title description allDay startTime endTime startDate endDate repeat repeatUntil
  calendarId version createdBy updatedBy
`;

const CALENDAR = 'id name color';

// The timing arguments: times for a timed event, dates for an all-day one, and null for
// the other pair.
function variables(input: EventInput) {
  return {
    title: input.title,
    description: input.description,
    calendarId: input.calendarId,
    allDay: input.allDay,
    startTime: input.allDay ? null : input.startTime,
    endTime: input.allDay ? null : input.endTime,
    startDate: input.allDay ? input.startDate : null,
    endDate: input.allDay ? input.endDate : null,
    repeat: input.repeat,
    repeatUntil: input.repeat ? input.repeatUntil : null,
  };
}

const EVENT_VARS = `
  $calendarId: ID, $title: String!, $description: String!, $allDay: Boolean!,
  $startTime: Int, $endTime: Int, $startDate: String, $endDate: String,
  $repeat: EventRepeat, $repeatUntil: String
`;

const EVENT_ARGS = `
  calendarId: $calendarId, title: $title, description: $description, allDay: $allDay,
  startTime: $startTime, endTime: $endTime, startDate: $startDate, endDate: $endDate,
  repeat: $repeat, repeatUntil: $repeatUntil
`;

// SESLogin's Calendar API (`Location.calendarEvents`, `createCalendarEvent`, …; its
// api/README.md "Calendar"), plus its equipment reservations for the Reservations
// calendar.
export function createCalendarApi(request: GraphQLRequest): CalendarApi {
  return {
    async locations() {
      const data = await request<{ tallyViewer: { locations: CalendarLocation[] } }>(
        'query TallyLocations { tallyViewer { locations { id name } } }',
      );
      return [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name));
    },

    async calendars(locationId) {
      const data = await request<{ tallyLocation: { calendars: Calendar[] } }>(
        `query TallyCalendars($locationId: ID!) { tallyLocation(id: $locationId) { calendars { ${CALENDAR} } } }`,
        { locationId },
      );
      return data.tallyLocation.calendars;
    },

    async occurrences(locationId, from, to) {
      const data = await request<{ tallyLocation: { calendarEvents: CalendarOccurrence[] } }>(
        `query TallyCalendarEvents($locationId: ID!, $from: Int!, $to: Int!) {
          tallyLocation(id: $locationId) {
            calendarEvents(from: $from, to: $to) { startTime endTime startDate endDate event { ${EVENT} } }
          }
        }`,
        { locationId, from, to },
      );
      return data.tallyLocation.calendarEvents;
    },

    async reservations(locationId, from, to) {
      const data = await request<{ tallyLocation: { equipmentReservations: CalendarReservation[] } }>(
        `query TallyCalendarReservations($locationId: ID!, $from: Int!) {
          tallyLocation(id: $locationId) {
            equipmentReservations(endingAfter: $from) {
              id startTime endTime reservedFor reservedForMemberIds reservedForViewer equipment { id name }
            }
          }
        }`,
        { locationId, from },
      );
      // SESLogin lists everything still to finish; keep those starting in the window.
      return data.tallyLocation.equipmentReservations.filter((r) => r.startTime < to);
    },

    async get(id) {
      const data = await request<{ calendarEvent: CalendarEvent | null }>(
        `query TallyCalendarEvent($id: ID!) { calendarEvent(id: $id) { ${EVENT} } }`,
        { id },
      );
      return data.calendarEvent;
    },

    async create(locationId, input) {
      const data = await request<{ createCalendarEvent: CalendarEvent }>(
        `mutation TallyCreateCalendarEvent($locationId: ID!, ${EVENT_VARS}) {
          createCalendarEvent(locationId: $locationId, ${EVENT_ARGS}) { ${EVENT} }
        }`,
        { locationId, ...variables(input) },
      );
      return data.createCalendarEvent;
    },

    async update(id, expectedVersion, input) {
      // Every field is sent, nulls included: a null calendar, repeat or end date clears it.
      const data = await request<{ updateCalendarEvent: CalendarEvent }>(
        `mutation TallyUpdateCalendarEvent($id: ID!, $expectedVersion: Int!, ${EVENT_VARS}) {
          updateCalendarEvent(id: $id, expectedVersion: $expectedVersion, ${EVENT_ARGS}) { ${EVENT} }
        }`,
        { id, expectedVersion, ...variables(input) },
      );
      return data.updateCalendarEvent;
    },

    async remove(id) {
      await request('mutation TallyDeleteCalendarEvent($id: ID!) { deleteCalendarEvent(id: $id) }', { id });
    },

    async createCalendar(locationId, name, color) {
      const data = await request<{ createCalendar: Calendar }>(
        `mutation TallyCreateCalendar($locationId: ID!, $name: String!, $color: CalendarColor!) {
          createCalendar(locationId: $locationId, name: $name, color: $color) { ${CALENDAR} }
        }`,
        { locationId, name, color },
      );
      return data.createCalendar;
    },

    async updateCalendar(id, name, color) {
      const data = await request<{ updateCalendar: Calendar }>(
        `mutation TallyUpdateCalendar($id: ID!, $name: String!, $color: CalendarColor!) {
          updateCalendar(id: $id, name: $name, color: $color) { ${CALENDAR} }
        }`,
        { id, name, color },
      );
      return data.updateCalendar;
    },

    async deleteCalendar(id) {
      await request('mutation TallyDeleteCalendar($id: ID!) { deleteCalendar(id: $id) }', { id });
    },
  };
}
