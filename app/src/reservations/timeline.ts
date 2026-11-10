// Pure layout for the Reservations timeline: days across, equipment down, a bar for each
// reservation. Times are Unix seconds and days are local days, the same as time.ts.

import { overlaps } from './time';
import type { Reservation } from './types';

export const DAYS_BEFORE = 28;
export const DAYS_AFTER = 84;
export const TOTAL_DAYS = DAYS_BEFORE + DAYS_AFTER;

export type TimelineRange = {
  // Local midnight starting the first day, and the one ending the last (Unix seconds).
  startTime: number;
  endTime: number;
  // Local midnight of each day, TOTAL_DAYS + 1 of them (the last is endTime). Days aren't
  // always 24 hours long across a daylight saving change, so they're not computed.
  dayStarts: number[];
  // Index of today's column.
  todayIndex: number;
};

const seconds = (d: Date) => Math.floor(d.getTime() / 1000);

// The 4 weeks before today to the 12 weeks after, in whole local days.
export function timelineRange(now: Date = new Date()): TimelineRange {
  const dayStarts: number[] = [];
  for (let i = 0; i <= TOTAL_DAYS; i++) {
    dayStarts.push(seconds(new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS_BEFORE + i)));
  }
  return { startTime: dayStarts[0], endTime: dayStarts[TOTAL_DAYS], dayStarts, todayIndex: DAYS_BEFORE };
}

// How far along the range a time is, in days (0 to TOTAL_DAYS), clamped. 2.5 is the middle
// of the third day.
export function dayPosition(time: number, range: TimelineRange): number {
  if (time <= range.startTime) return 0;
  if (time >= range.endTime) return TOTAL_DAYS;
  // Binary search for the last day starting at or before `time`.
  let lo = 0;
  let hi = TOTAL_DAYS - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (range.dayStarts[mid] <= time) lo = mid;
    else hi = mid - 1;
  }
  return lo + (time - range.dayStarts[lo]) / (range.dayStarts[lo + 1] - range.dayStarts[lo]);
}

// A bar's left edge and width in pixels, clamped to the range and never narrower than
// `minWidth` (so a short booking can be tapped), nor running off the end.
export function barGeometry(
  r: { startTime: number; endTime: number },
  range: TimelineRange,
  dayWidth: number,
  minWidth: number,
): { x: number; width: number } {
  const total = TOTAL_DAYS * dayWidth;
  const left = dayPosition(r.startTime, range) * dayWidth;
  const right = dayPosition(r.endTime, range) * dayWidth;
  const width = Math.max(right - left, minWidth);
  const x = Math.min(left, Math.max(total - width, 0));
  return { x, width };
}

// Whether a reservation overlaps the range at all.
export function inRange(r: { startTime: number; endTime: number }, range: TimelineRange): boolean {
  return overlaps(r, range);
}

// Gives each bar the first lane where it doesn't touch the bars already there, so
// overlapping ones stack instead of hiding each other. `gap` is the space kept between
// bars in a lane.
export function assignLanes<T extends { x: number; width: number }>(
  bars: T[],
  gap = 2,
): { items: (T & { lane: number })[]; laneCount: number } {
  const sorted = [...bars].sort((a, b) => a.x - b.x || b.width - a.width);
  const laneEnds: number[] = [];
  const items = sorted.map((bar) => {
    let lane = laneEnds.findIndex((end) => end + gap <= bar.x);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = bar.x + bar.width;
    return { ...bar, lane };
  });
  return { items, laneCount: laneEnds.length };
}

export type TimelineBar = { reservation: Reservation; x: number; width: number; lane: number };
export type TimelineRow = { equipmentId: string; name: string; type: string; bars: TimelineBar[]; laneCount: number };

// One row for each piece of equipment with a reservation in the range, by name, holding
// that equipment's reservations in lanes. A reservation of several pieces is in each
// row. Equipment deleted since gets no row.
export function buildTimelineRows(
  reservations: Reservation[],
  range: TimelineRange,
  dayWidth: number,
  minWidth: number,
): TimelineRow[] {
  const byEquipment = new Map<string, { name: string; type: string; list: Reservation[] }>();
  for (const r of reservations) {
    if (!inRange(r, range)) continue;
    for (const e of r.equipment) {
      let entry = byEquipment.get(e.id);
      if (!entry) byEquipment.set(e.id, (entry = { name: e.name, type: e.type, list: [] }));
      entry.list.push(r);
    }
  }
  const rows: TimelineRow[] = [];
  for (const [equipmentId, { name, type, list }] of byEquipment) {
    const { items, laneCount } = assignLanes(
      list.map((reservation) => ({ reservation, ...barGeometry(reservation, range, dayWidth, minWidth) })),
    );
    rows.push({ equipmentId, name, type, bars: items, laneCount });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.equipmentId.localeCompare(b.equipmentId));
}
