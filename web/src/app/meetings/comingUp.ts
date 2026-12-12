/** Events and reservations by day, to choose from. */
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
