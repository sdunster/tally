// Rules and formatting for reservation times. Times are Unix seconds, shown in the
// device's time zone, the same as the date and time picker that sets them.

type Range = { startTime: number; endTime: number };
type Booking = Range & { id: string; equipmentIds: string[] };

// Whether two ranges overlap. One ending exactly when the other starts doesn't, the same
// as SESLogin.
export function overlaps(a: Range, b: Range): boolean {
  return a.startTime < b.endTime && b.startTime < a.endTime;
}

// Whether two reservations clash: they overlap and share a piece of equipment.
export function clashes(a: Booking, b: Booking): boolean {
  return a.id !== b.id && overlaps(a, b) && a.equipmentIds.some((id) => b.equipmentIds.includes(id));
}

// For each reservation in a list, the others in it that it clashes with.
export function clashesWithin<T extends Booking>(list: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const a of list) {
    const others = list.filter((b) => clashes(a, b));
    if (others.length) out.set(a.id, others);
  }
  return out;
}

const toDate = (unixSeconds: number) => new Date(unixSeconds * 1000);

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Written out by hand: Intl's short dates differ between Hermes, browsers and Node.
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "Sat 25 Oct", with the year when it isn't this one.
function dayText(d: Date, now: Date): string {
  const day = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? day : `${day} ${d.getFullYear()}`;
}

// "9:00 am".
function timeText(d: Date): string {
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

// A day's heading: "Today", "Tomorrow", or e.g. "Sat 25 Oct" (with the year when it
// isn't this one).
export function dayTitle(unixSeconds: number, now: Date = new Date()): string {
  const d = toDate(unixSeconds);
  if (sameDay(d, now)) return 'Today';
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(d, tomorrow)) return 'Tomorrow';
  return dayText(d, now);
}

// "9:00 am – 5:00 pm" within one day, otherwise "Sat 25 Oct 9:00 am – Sun 26 Oct 5:00 pm".
// `withDay` adds the day to a single-day range too.
export function formatRange(range: Range, now: Date = new Date(), withDay = false): string {
  const start = toDate(range.startTime);
  const end = toDate(range.endTime);
  if (sameDay(start, end)) {
    const times = `${timeText(start)} – ${timeText(end)}`;
    return withDay ? `${dayText(start, now)}, ${times}` : times;
  }
  return `${dayText(start, now)} ${timeText(start)} – ${dayText(end, now)} ${timeText(end)}`;
}

// For one under way: "Until 5:00 pm" when it ends today, otherwise e.g. "Until Sun 26 Oct
// 2:00 am".
export function formatUntil(endTime: number, now: Date = new Date()): string {
  const end = toDate(endTime);
  return sameDay(end, now) ? `Until ${timeText(end)}` : `Until ${dayText(end, now)} ${timeText(end)}`;
}

// Whether it has started but not finished.
export function underWay(range: Range, now: Date = new Date()): boolean {
  const t = now.getTime() / 1000;
  return range.startTime <= t && t < range.endTime;
}

// Reservations in sections by the day they start, in order. One already under way is
// put under today, since that's when it matters.
export function groupByDay<T extends Range>(list: T[], now: Date = new Date()): { title: string; data: T[] }[] {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const sections: { title: string; data: T[] }[] = [];
  const sorted = [...list].sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  for (const item of sorted) {
    const title = dayTitle(Math.max(item.startTime, nowSeconds), now);
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(item);
    else sections.push({ title, data: [item] });
  }
  return sections;
}

// A new reservation's starting range: from the next whole hour, for two hours.
export function defaultRange(now: Date = new Date()): Range {
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const startTime = Math.floor(start.getTime() / 1000);
  return { startTime, endTime: startTime + 2 * 3600 };
}

// Seconds for a picked date, to the minute.
export function toSeconds(d: Date): number {
  return Math.floor(d.getTime() / 60000) * 60;
}

// What's wrong with a range, if anything: SESLogin's rules, checked before saving.
// `mustEnd` is false when editing a range that hasn't changed, which may have passed.
export function rangeProblem(range: Range, now: Date = new Date(), mustEnd = true): string | null {
  if (range.endTime <= range.startTime) return 'The end must be after the start.';
  if (range.endTime - range.startTime > 366 * 86400) return 'A reservation can be at most a year long.';
  if (mustEnd && range.endTime <= now.getTime() / 1000) return 'The end must be in the future.';
  return null;
}
