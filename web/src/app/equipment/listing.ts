/**
 * The unit's equipment in the store. The API lists it from an index that can lag a change
 * by a moment, so a change made here goes into the store, and shows from there until the
 * list is read again.
 */
import type {
  FetchPolicy,
  RecordProxy,
  RecordSourceProxy,
} from "relay-runtime";

const SETTLE_MS = 2_500;
let lastWrite = -Infinity;

/** Say that equipment was changed here, for {@link readPolicy}. */
export function markChanged() {
  lastWrite = Date.now();
}

/** How a page should read: from the store just after a change, or it could go back. */
export function readPolicy(): FetchPolicy {
  return Date.now() - lastWrite < SETTLE_MS
    ? "store-or-network"
    : "store-and-network";
}

function changeList(
  store: RecordSourceProxy,
  unitId: string,
  change: (items: RecordProxy[]) => RecordProxy[],
) {
  markChanged();
  const unit = store.getRoot().getLinkedRecord("tallyLocation", { id: unitId });
  const items = unit?.getLinkedRecords("equipment");
  if (unit && items) unit.setLinkedRecords(change([...items]), "equipment");
}

/** Put new equipment on the unit's list, and where its own page looks for it. */
export function listEquipment(
  store: RecordSourceProxy,
  unitId: string,
  item: RecordProxy | null | undefined,
) {
  if (!item) return;
  const id = item.getDataID();
  store.getRoot().setLinkedRecord(item, "equipment", { id });
  changeList(store, unitId, (items) =>
    items.some((i) => i.getDataID() === id) ? items : [...items, item],
  );
}

export function unlistEquipment(
  store: RecordSourceProxy,
  unitId: string,
  id: string,
) {
  changeList(store, unitId, (items) =>
    items.filter((i) => i.getDataID() !== id),
  );
}

interface Listed {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

// As in the app, though with numbers in order: HP-9 is before HP-11.
const collator = new Intl.Collator("en-AU", { numeric: true });

export function byName(a: Listed, b: Listed): number {
  return collator.compare(a.name, b.name) || a.id.localeCompare(b.id);
}

/** Whether the search is in the name or description, as the API and the app have it. */
export function matchesSearch(item: Listed, search: string): boolean {
  const q = search.trim().toLowerCase();
  return (
    item.name.toLowerCase().includes(q) ||
    item.description.toLowerCase().includes(q)
  );
}

/** How many items have each value. */
export function countBy<T>(
  items: readonly T[],
  value: (item: T) => string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items)
    counts.set(value(item), (counts.get(value(item)) ?? 0) + 1);
  return counts;
}
