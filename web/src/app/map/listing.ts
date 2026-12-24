/**
 * The unit's pins and layers in the store. The API lists them from an index that can lag a
 * change by a moment, so a change made here shows from the store until they are read again.
 */
import type { RecordProxy, RecordSourceProxy } from "relay-runtime";

type Field = "mapPins" | "mapLayers";

const unitRecord = (store: RecordSourceProxy, unitId: string) =>
  store.getRoot().getLinkedRecord("tallyLocation", { id: unitId });

export function listOnMap(
  store: RecordSourceProxy,
  unitId: string,
  field: Field,
  record: RecordProxy | null | undefined,
) {
  const unit = unitRecord(store, unitId);
  const listed = unit?.getLinkedRecords(field);
  if (!unit || !listed || !record) return;
  unit.setLinkedRecords([...listed, record], field);
}

/** Take a pin or layer away. A layer's pins stay, on no layer. */
export function unlistFromMap(
  store: RecordSourceProxy,
  unitId: string,
  field: Field,
  id: string,
) {
  const unit = unitRecord(store, unitId);
  const listed = unit?.getLinkedRecords(field);
  if (unit && listed)
    unit.setLinkedRecords(
      listed.filter((r) => r.getDataID() !== id),
      field,
    );
  store.delete(id);
}
