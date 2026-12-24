/**
 * What the list of reservations shows: which, under what day, how their times read, and
 * which of them overlap. The rules are the app's (app/src/reservations/time.ts). Times are
 * Unix seconds, shown in the browser's time zone.
 */
import type { RecordProxy, RecordSourceProxy } from "relay-runtime";

import {
  dateToDay,
  dayTitle,
  nowSeconds,
  rangeText,
  timeText,
  whenText,
} from "../meetings/time";

export interface Range {
  readonly startTime: number;
  readonly endTime: number;
}

interface Booking extends Range {
  readonly id: string;
  readonly equipmentIds: readonly string[];
}

/** Whether they overlap. One ending exactly as the other starts doesn't, as in the API. */
export function overlaps(a: Range, b: Range): boolean {
  return a.startTime < b.endTime && b.startTime < a.endTime;
}

/** How many of the others each one overlaps on the same equipment, by ID. */
export function countClashes(list: readonly Booking[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const a of list) {
    const n = list.filter(
      (b) =>
        a.id !== b.id &&
        overlaps(a, b) &&
        a.equipmentIds.some((id) => b.equipmentIds.includes(id)),
    ).length;
    if (n > 0) counts.set(a.id, n);
  }
  return counts;
}

export function underWay(r: Range, now: Date): boolean {
  const t = nowSeconds(now);
  return r.startTime <= t && t < r.endTime;
}

const dayOf = (unixSeconds: number) => dateToDay(new Date(unixSeconds * 1000));

/**
 * Those still to finish, by the day they start. One under way goes under today, since
 * that is when it matters.
 */
export function groupByDay<T extends Range>(
  list: readonly T[],
  now: Date,
): { title: string; items: T[] }[] {
  const t = nowSeconds(now);
  const groups: { title: string; items: T[] }[] = [];
  const coming = list
    .filter((r) => r.endTime > t)
    .sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
  for (const r of coming) {
    const title = dayTitle(dayOf(Math.max(r.startTime, t)), now);
    const last = groups.at(-1);
    if (last?.title === title) last.items.push(r);
    else groups.push({ title, items: [r] });
  }
  return groups;
}

/** Its times, under its day's heading: only one that ends on another day names days. */
export function timesText(r: Range, now: Date): string {
  const endsToday = dayOf(r.endTime) === dateToDay(now);
  if (underWay(r, now))
    return `Until ${endsToday ? timeText(r.endTime) : whenText(r.endTime, now)}`;
  return dayOf(r.startTime) === dayOf(r.endTime)
    ? `${timeText(r.startTime)} – ${timeText(r.endTime)}`
    : rangeText(r.startTime, r.endTime, now);
}

/** "you" when it is for whoever is signed in and nobody else. */
export function whoText(r: {
  readonly reservedFor: string;
  readonly reservedForViewer: boolean;
  readonly reservedForParties: readonly unknown[];
}): string {
  return r.reservedForViewer && r.reservedForParties.length === 1
    ? "you"
    : r.reservedFor;
}

const MAX_SECONDS = 366 * 86_400;

/**
 * What the API would refuse about its times. `moved` is false for a reservation whose
 * times are as they were, which may be over.
 */
export function rangeProblem(
  start: number | null,
  end: number | null,
  now: Date,
  moved: boolean,
): string | null {
  if (start === null || end === null) return "Choose when it starts and ends.";
  if (end <= start) return "The end must be after the start.";
  if (end - start > MAX_SECONDS)
    return "A reservation can be at most a year long.";
  if (moved && end <= nowSeconds(now)) return "The end must be in the future.";
  return null;
}

/**
 * Change the unit's reservations as they were read (ending after `endingAfter`). The API
 * lists them from an index that can lag a change by a moment, so one made here shows from
 * the store until they are read again.
 */
function change(
  store: RecordSourceProxy,
  unitId: string,
  endingAfter: number,
  to: (list: RecordProxy[]) => RecordProxy[],
) {
  const unit = store.getRoot().getLinkedRecord("tallyLocation", { id: unitId });
  const list = unit?.getLinkedRecords("equipmentReservations", { endingAfter });
  if (unit && list)
    unit.setLinkedRecords(to([...list]), "equipmentReservations", {
      endingAfter,
    });
}

export function listReservation(
  store: RecordSourceProxy,
  unitId: string,
  endingAfter: number,
  reservation: RecordProxy | null | undefined,
) {
  if (reservation)
    change(store, unitId, endingAfter, (list) =>
      list.some((r) => r.getDataID() === reservation.getDataID())
        ? list
        : [...list, reservation],
    );
}

export function unlistReservation(
  store: RecordSourceProxy,
  unitId: string,
  endingAfter: number,
  id: string,
) {
  change(store, unitId, endingAfter, (list) =>
    list.filter((r) => r.getDataID() !== id),
  );
}
