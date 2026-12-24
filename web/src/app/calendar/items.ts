/**
 * What the calendar shows and where, as in the app (app/src/calendar/time.ts). Days are
 * `YYYY-MM-DD` in the browser's time zone; an all-day event's dates have none, and are
 * used as they are.
 */
import type { Party } from "../meetings/parties";
import {
  addDays,
  dateToDay,
  DAY_SECONDS,
  dayTitle,
  dayToDate,
  firstDay,
  lastDay,
  nextHour,
  nowSeconds,
  timeText,
  type Timing,
} from "../meetings/time";
import { colorHex, NO_CALENDAR_COLOR, RESERVATIONS_COLOR } from "./colors";

/** What picks the unit's equipment reservations, beside the calendars' IDs. */
export const RESERVATIONS = "reservations";

export interface Calendar {
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

export type Repeat = "DAILY" | "WEEKLY";

interface Occurrence extends Timing {
  readonly event: {
    readonly id: string;
    readonly title: string;
    readonly calendarId?: string | null;
    readonly repeat?: string | null;
  };
}

interface Reservation {
  readonly id: string;
  readonly startTime: number;
  readonly endTime: number;
  readonly reservedFor: string;
  readonly reservedForParties: readonly Party[];
  readonly reservedForViewer: boolean;
  readonly equipment: readonly { readonly name: string }[];
}

/** An occurrence of an event, or a reservation. */
export interface CalendarItem extends Timing {
  readonly key: string;
  readonly kind: "event" | "reservation";
  readonly id: string;
  readonly title: string;
  readonly color: string;
  readonly calendarId: string | null;
  readonly repeats: boolean;
}

export function toItems(
  occurrences: readonly Occurrence[],
  reservations: readonly Reservation[],
  calendars: readonly Calendar[],
): CalendarItem[] {
  const colors = new Map(calendars.map((c) => [c.id, colorHex(c.color)]));
  return [
    ...occurrences.map(
      ({ event, startTime, endTime, startDate, endDate }): CalendarItem => ({
        key: `${event.id}@${startTime ?? startDate}`,
        kind: "event",
        id: event.id,
        title: event.title,
        color: colors.get(event.calendarId ?? "") ?? NO_CALENDAR_COLOR,
        calendarId: event.calendarId ?? null,
        repeats: event.repeat != null,
        startTime,
        endTime,
        startDate,
        endDate,
      }),
    ),
    ...reservations.map((r): CalendarItem => ({
      key: `reservation:${r.id}`,
      kind: "reservation",
      id: r.id,
      title: reservationTitle(r),
      color: RESERVATIONS_COLOR,
      calendarId: null,
      repeats: false,
      startTime: r.startTime,
      endTime: r.endTime,
    })),
  ];
}

function reservationTitle(r: Reservation): string {
  const equipment =
    r.equipment.map((e) => e.name).join(", ") || "Deleted equipment";
  const yours = r.reservedForViewer && r.reservedForParties.length === 1;
  return `${equipment} · ${yours ? "you" : r.reservedFor}`;
}

/** The calendars picked, less any deleted since. */
export function livePicks(
  picked: readonly string[],
  calendars: readonly Calendar[],
): string[] {
  return picked.filter(
    (id) => id === RESERVATIONS || calendars.some((c) => c.id === id),
  );
}

/** With none picked everything shows, which is the only way to see events in no calendar. */
export function isShown(
  item: CalendarItem,
  picked: readonly string[],
): boolean {
  if (picked.length === 0) return true;
  return picked.includes(
    item.kind === "reservation" ? RESERVATIONS : (item.calendarId ?? ""),
  );
}

/** The items on each of `days`, all-day ones first and then by start. */
export function onDays(
  items: readonly CalendarItem[],
  days: readonly string[],
): Map<string, CalendarItem[]> {
  const start = (i: CalendarItem) => i.startTime ?? -Infinity;
  const sorted = [...items].sort((a, b) =>
    start(a) === start(b)
      ? a.title.localeCompare(b.title) || a.key.localeCompare(b.key)
      : start(a) - start(b),
  );
  return new Map(
    days.map((day) => [
      day,
      sorted.filter((i) => firstDay(i) <= day && day <= lastDay(i)),
    ]),
  );
}

/** The weeks a month is on, from Monday, with the days either side that fill them. */
export function monthWeeks(day: string): string[][] {
  const first = dayToDate(`${day.slice(0, 7)}-01`);
  const last = dateToDay(
    new Date(first.getFullYear(), first.getMonth() + 1, 0),
  );
  const weeks: string[][] = [];
  let monday = addDays(dateToDay(first), -((first.getDay() + 6) % 7));
  while (monday <= last) {
    const from = monday;
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(from, i)));
    monday = addDays(monday, 7);
  }
  return weeks;
}

/** From the start of the first day to the end of the last, in Unix seconds. */
export function daysWindow(days: readonly string[]): {
  from: number;
  to: number;
} {
  return {
    from: nowSeconds(dayToDate(days[0])),
    to: nowSeconds(dayToDate(addDays(days[days.length - 1], 1))),
  };
}

/** The day to show on going `months` on: today in this month, or else the first. */
export function otherMonth(day: string, months: number, today: string): string {
  const d = dayToDate(`${day.slice(0, 7)}-01`);
  d.setMonth(d.getMonth() + months);
  const first = dateToDay(d);
  return first.slice(0, 7) === today.slice(0, 7) ? today : first;
}

/** A day as it is in the page's address, or null if it isn't one. */
export function parseDay(text: string | null): string | null {
  if (!text || !/^[1-9]\d{3}-\d\d-\d\d$/.test(text)) return null;
  return dateToDay(dayToDate(text)) === text ? text : null;
}

const longMonth = new Intl.DateTimeFormat("en-AU", {
  month: "long",
  year: "numeric",
});

/** "December 2026". */
export function monthTitle(day: string): string {
  return longMonth.format(dayToDate(day));
}

/**
 * When an item is, on one of its days: "All day", "9:00 am – 5:00 pm", or for one over
 * several, "From 6:00 pm", "All day" and "Until 2:00 am".
 */
export function timeOnDay(item: Timing, day: string): string {
  if (item.startTime == null || item.endTime == null) return "All day";
  const [first, last] = [firstDay(item), lastDay(item)];
  if (first === last)
    return `${timeText(item.startTime)} – ${timeText(item.endTime)}`;
  if (day === first) return `From ${timeText(item.startTime)}`;
  if (day === last) return `Until ${timeText(item.endTime)}`;
  return "All day";
}

/** "7 pm" or "7:30 pm", where there is little room: null unless it starts on the day. */
export function startOnDay(item: Timing, day: string): string | null {
  if (item.startTime == null || firstDay(item) !== day) return null;
  return timeText(item.startTime).replace(":00", "");
}

/** Every week until Mon 3 Nov. */
export function repeatText(repeat: Repeat, until: string | null): string {
  const every = repeat === "DAILY" ? "Every day" : "Every week";
  return until ? `${every} until ${dayTitle(until)}` : `${every}, with no end`;
}

/** When a new event on `day` starts, for an hour: the next hour today, otherwise 9 am. */
export function defaultStart(day: string, now: Date = new Date()): number {
  if (day === dateToDay(now)) return nextHour(now);
  const d = dayToDate(day);
  d.setHours(9);
  return nowSeconds(d);
}

export interface EventDraft {
  readonly title: string;
  readonly timing:
    | { readonly startTime: number; readonly endTime: number }
    | { readonly startDate: string; readonly endDate: string };
  readonly repeat: Repeat | null;
  readonly repeatUntil: string | null;
}

/** What the API would refuse an event for, if anything (see api/src/calendar.rs). */
export function eventProblem(draft: EventDraft): string | null {
  const { timing, repeat, repeatUntil } = draft;
  if (!draft.title.trim()) return "Give the event a title.";
  let seconds: number;
  if ("startDate" in timing) {
    if (timing.endDate < timing.startDate)
      return "The last day can’t be before the first.";
    seconds = (daysBetween(timing.startDate, timing.endDate) + 1) * DAY_SECONDS;
  } else {
    if (timing.endTime <= timing.startTime)
      return "The end must be after the start.";
    seconds = timing.endTime - timing.startTime;
  }
  if (repeat === "DAILY" && seconds > DAY_SECONDS)
    return "An event that repeats daily can be at most a day long.";
  if (repeat === "WEEKLY" && seconds > 7 * DAY_SECONDS)
    return "An event that repeats weekly can be at most a week long.";
  if (seconds > 366 * DAY_SECONDS)
    return "An event can be at most a year long.";
  if (repeat && repeatUntil && repeatUntil < firstDay(timing))
    return "It can’t stop repeating before it starts.";
  return null;
}

/** Counted in UTC, where every day is as long. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 1000 / DAY_SECONDS);
}
