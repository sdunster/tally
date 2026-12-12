/** Events and reservations together, by day, for the Add panel. */
import type { LinkField, LinkIds } from "./links";
import { MAX_LINKS } from "./links";
import {
  dateToDay,
  dayTitle,
  firstDay,
  lastDay,
  timeText,
  type Timing,
} from "./time";

export interface UpcomingItem extends Timing {
  readonly kind: "event" | "reservation";
  readonly id: string;
  readonly title: string;
  readonly detail: string;
}

export interface UpcomingDay {
  title: string;
  items: (UpcomingItem & { when: string })[];
}

export const fieldOf = (item: UpcomingItem): LinkField =>
  item.kind === "event" ? "calendarEventIds" : "reservationIds";

/**
 * The items on from today to `last`, under the day each starts (today, for one already
 * under way), all-day ones first.
 */
export function byDay(
  items: readonly UpcomingItem[],
  last: string,
  now: Date = new Date(),
): UpcomingDay[] {
  const today = dateToDay(now);
  const sortTime = (i: UpcomingItem) => i.startTime ?? -1;
  const dayOf = (i: UpcomingItem) =>
    firstDay(i) < today ? today : firstDay(i);
  const days = new Map<string, UpcomingDay>();
  const shown = items
    .filter((i) => lastDay(i) >= today && firstDay(i) <= last)
    .sort(
      (a, b) =>
        dayOf(a).localeCompare(dayOf(b)) ||
        sortTime(a) - sortTime(b) ||
        a.title.localeCompare(b.title),
    );
  for (const item of shown) {
    const day = dayOf(item);
    const group = days.get(day) ?? { title: dayTitle(day, now), items: [] };
    group.items.push({ ...item, when: whenOnDay(item, day) });
    days.set(day, group);
  }
  return [...days.values()];
}

function whenOnDay(item: UpcomingItem, day: string): string {
  if (item.startTime == null) return "All day";
  return firstDay(item) < day ? "Under way" : timeText(item.startTime);
}

/**
 * The links for one topic of everything coming up. An event that repeats is linked
 * once, and a topic holds only so many of each: `left` is how many didn't fit.
 */
export function linksOf(days: readonly UpcomingDay[]): {
  links: Pick<LinkIds, "calendarEventIds" | "reservationIds">;
  left: number;
} {
  const ids = (kind: UpcomingItem["kind"]) => [
    ...new Set(
      days.flatMap((d) =>
        d.items.filter((i) => i.kind === kind).map((i) => i.id),
      ),
    ),
  ];
  const events = ids("event");
  const reservations = ids("reservation");
  const over = (list: string[]) => Math.max(0, list.length - MAX_LINKS);
  return {
    links: {
      calendarEventIds: events.slice(0, MAX_LINKS),
      reservationIds: reservations.slice(0, MAX_LINKS),
    },
    left: over(events) + over(reservations),
  };
}
