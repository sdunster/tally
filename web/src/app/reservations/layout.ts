/**
 * Where things go on the timeline: days across, equipment down, and a bar for each
 * reservation, as in the app (app/src/reservations/timeline.ts). Days are the browser's.
 */
import { overlaps, type Range } from "./listing";

export const DAYS_BEFORE = 28;
export const DAYS_AFTER = 84;
export const TOTAL_DAYS = DAYS_BEFORE + DAYS_AFTER;

/**
 * Midnight at the start of each day, from 4 weeks before today to 12 weeks after, and the
 * midnight that ends the last. Worked out one by one, since a day isn't always 24 hours.
 */
export function timelineDays(now: Date): number[] {
  return Array.from(
    { length: TOTAL_DAYS + 1 },
    (_, i) =>
      new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - DAYS_BEFORE + i,
      ).getTime() / 1000,
  );
}

/** How many days along a time is: 2.5 is the middle of the third. Kept within them. */
export function dayPosition(time: number, days: readonly number[]): number {
  const next = days.findIndex((d) => d > time);
  if (next === 0) return 0;
  if (next === -1) return TOTAL_DAYS;
  const start = days[next - 1];
  return next - 1 + (time - start) / (days[next] - start);
}

export interface Bar<T> {
  reservation: T;
  x: number;
  width: number;
  /** Which line of its row it is on: bars that would touch stack instead. */
  lane: number;
}

export interface Row<T> {
  id: string;
  name: string;
  bars: Bar<T>[];
  lanes: number;
}

interface Reserved extends Range {
  readonly equipment: readonly { readonly id: string; readonly name: string }[];
}

const GAP = 2;

function toBars<T extends Range>(
  list: readonly T[],
  days: readonly number[],
  dayWidth: number,
  minWidth: number,
): { bars: Bar<T>[]; lanes: number } {
  const ends: number[] = [];
  const bars = list
    .map((reservation) => {
      const left = dayPosition(reservation.startTime, days) * dayWidth;
      const right = dayPosition(reservation.endTime, days) * dayWidth;
      const width = Math.max(right - left, minWidth);
      return {
        reservation,
        x: Math.min(left, TOTAL_DAYS * dayWidth - width),
        width,
      };
    })
    .sort((a, b) => a.x - b.x || b.width - a.width)
    .map((bar) => {
      const free = ends.findIndex((end) => end + GAP <= bar.x);
      const lane = free === -1 ? ends.length : free;
      ends[lane] = bar.x + bar.width;
      return { ...bar, lane };
    });
  return { bars, lanes: ends.length };
}

/**
 * A row for each piece of equipment reserved in those days, by name. A reservation of
 * several is in each one's row; equipment deleted since has none. No bar is narrower than
 * `minWidth`, so that a short one can be clicked.
 */
export function timelineRows<T extends Reserved>(
  reservations: readonly T[],
  days: readonly number[],
  dayWidth: number,
  minWidth: number,
): Row<T>[] {
  const shown = { startTime: days[0], endTime: days[TOTAL_DAYS] };
  const byEquipment = new Map<string, { name: string; list: T[] }>();
  for (const r of reservations) {
    if (!overlaps(r, shown)) continue;
    for (const { id, name } of r.equipment) {
      const row = byEquipment.get(id) ?? { name, list: [] };
      row.list.push(r);
      byEquipment.set(id, row);
    }
  }
  return [...byEquipment]
    .map(([id, { name, list }]) => ({
      id,
      name,
      ...toBars(list, days, dayWidth, minWidth),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
