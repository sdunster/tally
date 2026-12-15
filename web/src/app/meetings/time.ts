/**
 * Dates and times for the meeting screens, in the browser's time zone (as the app
 * shows them in the phone's). Days are `YYYY-MM-DD`; times are Unix seconds.
 */

const pad = (n: number) => String(n).padStart(2, "0");
const toDate = (unixSeconds: number) => new Date(unixSeconds * 1000);

export const DAY_SECONDS = 86_400;

export function nowSeconds(now: Date = new Date()): number {
  return Math.floor(now.getTime() / 1000);
}

export function dateToDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dayToDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(day: string, days: number): string {
  const d = dayToDate(day);
  d.setDate(d.getDate() + days);
  return dateToDay(d);
}

const shortDay = new Intl.DateTimeFormat("en-AU", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

/** "Today", "Tomorrow" or "Sat 21 Nov", with the year when it isn't this one. */
export function dayTitle(day: string, now: Date = new Date()): string {
  const today = dateToDay(now);
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  const text = shortDay.format(dayToDate(day)).replace(",", "");
  return day.slice(0, 4) === today.slice(0, 4)
    ? text
    : `${text} ${day.slice(0, 4)}`;
}

/** "9:00 am". */
export function timeText(unixSeconds: number): string {
  const d = toDate(unixSeconds);
  const h = d.getHours();
  return `${h % 12 || 12}:${pad(d.getMinutes())} ${h < 12 ? "am" : "pm"}`;
}

/** "Today, 9:00 am". */
export function whenText(unixSeconds: number, now: Date = new Date()): string {
  return `${dayTitle(dateToDay(toDate(unixSeconds)), now)}, ${timeText(unixSeconds)}`;
}

/** "Sat 21 Nov, 9:00 am – 12:00 pm", or with both days when it ends on another. */
export function rangeText(
  start: number,
  end: number,
  now: Date = new Date(),
): string {
  return dateToDay(toDate(start)) === dateToDay(toDate(end))
    ? `${whenText(start, now)} – ${timeText(end)}`
    : `${whenText(start, now)} – ${whenText(end, now)}`;
}

/** When a meeting is planned for, or once it has begun, when it really was. */
export function meetingText(
  m: {
    readonly startsAt: number;
    readonly startedAt?: number | null;
    readonly finishedAt?: number | null;
  },
  now: Date = new Date(),
): string {
  if (m.startedAt == null) return whenText(m.startsAt, now);
  return m.finishedAt == null
    ? whenText(m.startedAt, now)
    : rangeText(m.startedAt, m.finishedAt, now);
}

/** When something is: a timed range, or an all-day event's date or dates. */
export interface Timing {
  readonly startTime?: number | null;
  readonly endTime?: number | null;
  readonly startDate?: string | null;
  readonly endDate?: string | null;
}

export function timingText(t: Timing, now: Date = new Date()): string {
  if (t.startTime != null && t.endTime != null)
    return rangeText(t.startTime, t.endTime, now);
  if (!t.startDate) return "";
  const first = dayTitle(t.startDate, now);
  return t.endDate && t.endDate !== t.startDate
    ? `${first} – ${dayTitle(t.endDate, now)}`
    : first;
}

/** The first day it is on. */
export function firstDay(t: Timing): string {
  return t.startDate ?? dateToDay(toDate(t.startTime ?? 0));
}

/** The last day it is on; a timed one ending at midnight isn't on the next day. */
export function lastDay(t: Timing): string {
  if (t.startDate) return t.endDate ?? t.startDate;
  return dateToDay(
    toDate(Math.max(t.startTime ?? 0, (t.endTime ?? t.startTime ?? 0) - 1)),
  );
}

/** A time as a `datetime-local` input has it, and back (null when blank). */
export function toInput(unixSeconds: number): string {
  const d = toDate(unixSeconds);
  return `${dateToDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromInput(value: string): number | null {
  const ms = new Date(value).getTime();
  return value && Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

/** The next whole hour. */
export function nextHour(now: Date = new Date()): number {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return nowSeconds(d);
}

/** "12 min", "1 h 05 min": how long a meeting has been going. */
export function elapsedText(fromSeconds: number, toSeconds: number): string {
  const minutes = Math.max(0, Math.floor((toSeconds - fromSeconds) / 60));
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${pad(minutes % 60)} min`;
}

/** A running meeting's timer: minutes and seconds ("12:05"), then from an hour, hours and minutes ("1:05"). */
export function timerText(fromSeconds: number, toSeconds: number): string {
  const seconds = Math.max(0, toSeconds - fromSeconds);
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}:${pad(seconds % 60)}`
    : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
}
