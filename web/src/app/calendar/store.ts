/**
 * Changes made here, put into what has been read: the API lists from indexes that can lag
 * a change by a moment.
 */
import type { RecordProxy, RecordSourceProxy } from "relay-runtime";

import type { daysWindow } from "./items";

type Window = ReturnType<typeof daysWindow>;

function unitRecord(store: RecordSourceProxy, unitId: string) {
  return store.getRoot().getLinkedRecord("tallyLocation", { id: unitId });
}

/** Take every occurrence of a deleted event out of a window. */
export function removeEvent(
  store: RecordSourceProxy,
  unitId: string,
  window: Window,
  id: string,
) {
  const unit = unitRecord(store, unitId);
  const occurrences = unit?.getLinkedRecords("calendarEvents", window);
  if (!unit || !occurrences) return;
  unit.setLinkedRecords(
    occurrences.filter((o) => o.getLinkedRecord("event")?.getDataID() !== id),
    "calendarEvents",
    window,
  );
}

export function removeReservation(
  store: RecordSourceProxy,
  unitId: string,
  { from }: Window,
  id: string,
) {
  const unit = unitRecord(store, unitId);
  const args = { endingAfter: from };
  const reservations = unit?.getLinkedRecords("equipmentReservations", args);
  if (!unit || !reservations) return;
  unit.setLinkedRecords(
    reservations.filter((r) => r.getDataID() !== id),
    "equipmentReservations",
    args,
  );
}

export function addCalendar(
  store: RecordSourceProxy,
  unitId: string,
  calendar: RecordProxy | null | undefined,
) {
  const unit = unitRecord(store, unitId);
  if (!unit || !calendar) return;
  unit.setLinkedRecords(
    [...(unit.getLinkedRecords("calendars") ?? []), calendar],
    "calendars",
  );
}

/** Take a calendar away; its events stay, in none. */
export function removeCalendar(
  store: RecordSourceProxy,
  unitId: string,
  id: string,
) {
  const unit = unitRecord(store, unitId);
  unit?.setLinkedRecords(
    (unit.getLinkedRecords("calendars") ?? []).filter(
      (c) => c.getDataID() !== id,
    ),
    "calendars",
  );
}
