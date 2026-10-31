// Rules and formatting for the Calendar. Days are `YYYY-MM-DD` in the device's time
// zone, like the pickers that set them; an all-day event's dates are used as they are
// (they have no time zone), and a timed one is shown on each local day it touches.

import { forYouAlone } from '@/reservations/types';
import { addDays, dateToDay, dayToDate } from '@/tasks/dates';

import { colorHex, NO_CALENDAR_COLOR, RESERVATIONS_COLOR } from './colors';
import type { Calendar, CalendarOccurrence, CalendarReservation, EventInput, EventRepeat } from './types';

export { addDays, dateToDay, dayToDate };

// The id the Reservations calendar has in a selection of calendars.
export const RESERVATIONS = 'reservations';

// Something to show in the calendar: an occurrence of an event, or a reservation.
export type CalendarItem = {
  // Unique within a window: an event's id and when this occurrence starts.
  key: string;
  kind: 'event' | 'reservation';
  // The event's or reservation's id, to open it.
  id: string;
  title: string;
  color: string;
  // The event's calendar; null for reservations and events in none.
  calendarId: string | null;
  allDay: boolean;
  startTime: number | null;
  endTime: number | null;
  startDate: string | null;
  endDate: string | null;
  repeat: EventRepeat | null;
};

function reservationTitle(r: CalendarReservation): string {
  const names = r.equipment.map((e) => e.name).join(', ') || 'Equipment deleted';
  return `${names} · ${forYouAlone(r) ? 'you' : r.reservedFor}`;
}

// Occurrences and reservations as calendar items, coloured by their calendar.
export function toItems(
  occurrences: CalendarOccurrence[],
  reservations: CalendarReservation[],
  calendars: Calendar[],
): CalendarItem[] {
  const color = new Map(calendars.map((c) => [c.id, colorHex(c.color)]));
  return [
    ...occurrences.map((o): CalendarItem => ({
      key: `${o.event.id}@${o.startTime ?? o.startDate}`,
      kind: 'event',
      id: o.event.id,
      title: o.event.title,
      color: (o.event.calendarId && color.get(o.event.calendarId)) || NO_CALENDAR_COLOR,
      calendarId: o.event.calendarId,
      allDay: o.event.allDay,
      startTime: o.startTime,
      endTime: o.endTime,
      startDate: o.startDate,
      endDate: o.endDate,
      repeat: o.event.repeat,
    })),
    ...reservations.map((r): CalendarItem => ({
      key: `reservation:${r.id}`,
      kind: 'reservation',
      id: r.id,
      title: reservationTitle(r),
      color: RESERVATIONS_COLOR,
      calendarId: null,
      allDay: false,
      startTime: r.startTime,
      endTime: r.endTime,
      startDate: null,
      endDate: null,
      repeat: null,
    })),
  ];
}

// The calendars actually picked: the selection, less any calendar deleted since. Empty
// means none are picked, so everything shows.
export function effectiveSelection(selection: string[], calendars: Calendar[]): string[] {
  return selection.filter((id) => id === RESERVATIONS || calendars.some((c) => c.id === id));
}

// Whether an item shows for a selection. With nothing picked, everything does: every
// event, in a calendar or not, and the reservations. Otherwise only events in a picked
// calendar, and the reservations if Reservations is picked.
export function isVisible(item: CalendarItem, selection: string[]): boolean {
  if (selection.length === 0) return true;
  if (item.kind === 'reservation') return selection.includes(RESERVATIONS);
  return item.calendarId !== null && selection.includes(item.calendarId);
}

// Pick or unpick one calendar.
export function toggleSelection(selection: string[], id: string): string[] {
  return selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id];
}

const toDate = (unixSeconds: number) => new Date(unixSeconds * 1000);

// The local days an item is on, in order.
export function itemDays(item: CalendarItem): string[] {
  let first: string;
  let last: string;
  if (item.startDate !== null) {
    first = item.startDate;
    last = item.endDate ?? item.startDate;
  } else {
    const start = item.startTime ?? 0;
    first = dateToDay(toDate(start));
    // It ends at its end, so one ending at midnight isn't on the next day.
    last = dateToDay(toDate(Math.max(start, (item.endTime ?? start) - 1)));
  }
  const days: string[] = [];
  for (let d = first; d <= last && days.length < 400; d = addDays(d, 1)) days.push(d);
  return days;
}

function sortOnDay(a: CalendarItem, b: CalendarItem): number {
  // All-day events first, then by start, then by title.
  const aStart = a.allDay ? -Infinity : (a.startTime ?? 0);
  const bStart = b.allDay ? -Infinity : (b.startTime ?? 0);
  return aStart - bStart || a.title.localeCompare(b.title) || a.key.localeCompare(b.key);
}

// The items on each day, all day ones first then by start.
export function byDay(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const out = new Map<string, CalendarItem[]>();
  for (const item of items) {
    for (const day of itemDays(item)) {
      const list = out.get(day);
      if (list) list.push(item);
      else out.set(day, [item]);
    }
  }
  for (const list of out.values()) list.sort(sortOnDay);
  return out;
}

// The weeks of a month's grid, Monday first, each seven days; days from the months either
// side fill the first and last weeks. `month` is 0-based, like Date.
export function monthGrid(year: number, month: number): string[][] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  let day = addDays(dateToDay(first), -offset);
  const lastOfMonth = dateToDay(new Date(year, month + 1, 0));
  const weeks: string[][] = [];
  while (weeks.length === 0 || day <= lastOfMonth) {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(day);
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

// The Unix-seconds window from the start of `first` to the end of `last`, local time.
export function dayWindow(first: string, last: string): { from: number; to: number } {
  return {
    from: Math.floor(dayToDate(first).getTime() / 1000),
    to: Math.floor(dayToDate(addDays(last, 1)).getTime() / 1000),
  };
}

// Written out by hand: Intl's dates differ between Hermes, browsers and Node.
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

// "October 2026".
export function monthTitle(year: number, month: number): string {
  return `${LONG_MONTHS[month]} ${year}`;
}

// "Sat 24 Oct", with the year when it isn't this one.
export function dayText(day: string, today: string = dateToDay(new Date())): string {
  const d = dayToDate(day);
  const text = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? text : `${text} ${d.getFullYear()}`;
}

// A day's heading: "Today", "Tomorrow", or e.g. "Sat 24 Oct".
export function dayTitle(day: string, today: string = dateToDay(new Date())): string {
  if (day === today) return 'Today';
  if (day === addDays(today, 1)) return 'Tomorrow';
  return dayText(day, today);
}

// "9:00 am".
export function timeText(unixSeconds: number): string {
  const d = toDate(unixSeconds);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

// When an item is, on one of its days: "All day", "9:00 am – 5:00 pm", or for one
// spanning days "From 6:00 pm", "All day" in between and "Until 2:00 am".
export function timeOnDay(item: CalendarItem, day: string): string {
  if (item.allDay || item.startTime === null || item.endTime === null) return 'All day';
  const days = itemDays(item);
  const first = days[0];
  const last = days[days.length - 1];
  if (first === last) return `${timeText(item.startTime)} – ${timeText(item.endTime)}`;
  if (day === first) return `From ${timeText(item.startTime)}`;
  if (day === last) return `Until ${timeText(item.endTime)}`;
  return 'All day';
}

// "Repeats weekly", "Repeats daily until Mon 3 Nov".
export function repeatText(repeat: EventRepeat, until: string | null, today?: string): string {
  const base = repeat === 'DAILY' ? 'Repeats daily' : 'Repeats weekly';
  return until ? `${base} until ${dayText(until, today)}` : base;
}

// A new event's starting time on `day`: from the next whole hour when it's today,
// otherwise 9 am, for an hour.
export function defaultTimes(day: string, now: Date = new Date()): { startTime: number; endTime: number } {
  let start: Date;
  if (day === dateToDay(now)) {
    start = new Date(now);
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + 1);
  } else {
    start = dayToDate(day);
    start.setHours(9);
  }
  const startTime = Math.floor(start.getTime() / 1000);
  return { startTime, endTime: startTime + 3600 };
}

// Seconds for a picked date, to the minute.
export function toSeconds(d: Date): number {
  return Math.floor(d.getTime() / 60000) * 60;
}

const DAY = 86400;

// What's wrong with an event, if anything: SESLogin's rules, checked before saving.
export function eventProblem(input: EventInput): string | null {
  if (!input.title.trim()) return 'Give the event a title.';
  let length: number;
  let firstDay: string;
  if (input.allDay) {
    if (input.endDate < input.startDate) return 'The last day can’t be before the first.';
    length =
      (Math.round((dayToDate(input.endDate).getTime() - dayToDate(input.startDate).getTime()) / 1000 / DAY) + 1) * DAY;
    firstDay = input.startDate;
  } else {
    if (input.endTime <= input.startTime) return 'The end must be after the start.';
    length = input.endTime - input.startTime;
    firstDay = dateToDay(toDate(input.startTime));
  }
  if (input.repeat === 'DAILY' && length > DAY) return 'An event that repeats daily can be at most a day long.';
  if (input.repeat === 'WEEKLY' && length > 7 * DAY) return 'An event that repeats weekly can be at most a week long.';
  if (!input.repeat && length > 366 * DAY) return 'An event can be at most a year long.';
  if (input.repeat && input.repeatUntil && input.repeatUntil < firstDay) {
    return 'It can’t stop repeating before it starts.';
  }
  return null;
}
