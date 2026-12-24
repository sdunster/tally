/**
 * The API lists roles from an index that can lag a change by a moment, so a change made
 * here goes into the store and shows from there until the list is read again.
 */
import type { RecordProxy, RecordSourceProxy } from "relay-runtime";

function changeRoles(
  store: RecordSourceProxy,
  unitId: string,
  change: (roles: RecordProxy[]) => RecordProxy[],
) {
  const unit = store.getRoot().getLinkedRecord("tallyLocation", { id: unitId });
  const roles = unit?.getLinkedRecords("onCallRoles");
  if (roles) unit?.setLinkedRecords(change([...roles]), "onCallRoles");
}

export function listRole(
  store: RecordSourceProxy,
  unitId: string,
  role: RecordProxy | null | undefined,
) {
  if (role) changeRoles(store, unitId, (roles) => [...roles, role]);
}

export function unlistRole(
  store: RecordSourceProxy,
  unitId: string,
  id: string,
) {
  changeRoles(store, unitId, (roles) =>
    roles.filter((r) => r.getDataID() !== id),
  );
}
