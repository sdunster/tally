/**
 * Which tasks a list shows, worked out here as well as by the API: it lists tasks from an
 * index that can lag a change by a moment, so a change made here goes into the store and
 * shows from there until the list is read again.
 */
import type { RecordProxy, RecordSourceProxy } from "relay-runtime";

import type { TaskView } from "./dates";

const VIEWS: readonly TaskView[] = ["DUE", "SCHEDULED"];

interface Listed {
  readonly id: string;
  readonly open: boolean;
  readonly overdue: boolean;
  readonly showDate: string;
  readonly createdAt: number;
  readonly list?: { readonly id: string } | null;
}

/** The tasks that belong in a view, in the API's order: overdue first, then by date. */
export function arrange<T extends Listed>(
  tasks: readonly T[],
  view: TaskView,
  listId: string | null,
  today: string,
): T[] {
  return tasks
    .filter(
      (t) =>
        t.open &&
        t.showDate > today === (view === "SCHEDULED") &&
        (!listId || t.list?.id === listId),
    )
    .sort(
      (a, b) =>
        (view === "DUE" ? Number(b.overdue) - Number(a.overdue) : 0) ||
        a.showDate.localeCompare(b.showDate) ||
        a.createdAt - b.createdAt ||
        a.id.localeCompare(b.id),
    );
}

function unitRecord(store: RecordSourceProxy, unitId: string) {
  return store.getRoot().getLinkedRecord("tallyLocation", { id: unitId });
}

/** Change every list of the unit's tasks that has been read. */
function changeLists(
  store: RecordSourceProxy,
  unitId: string,
  change: (tasks: RecordProxy[]) => RecordProxy[],
) {
  const unit = unitRecord(store, unitId);
  if (!unit) return;
  const lists = unit.getLinkedRecords("taskLists") ?? [];
  for (const view of VIEWS)
    for (const listId of [null, ...lists.map((l) => l.getDataID())]) {
      const tasks = unit.getLinkedRecords("tasks", { view, listId });
      if (tasks)
        unit.setLinkedRecords(change([...tasks]), "tasks", { view, listId });
    }
}

/** Offer a saved task to every list; {@link arrange} leaves it out where it isn't due. */
export function listTask(
  store: RecordSourceProxy,
  unitId: string,
  task: RecordProxy | null | undefined,
) {
  if (!task) return;
  const id = task.getDataID();
  changeLists(store, unitId, (tasks) =>
    tasks.some((t) => t.getDataID() === id) ? tasks : [...tasks, task],
  );
}

export function unlistTask(
  store: RecordSourceProxy,
  unitId: string,
  id: string,
) {
  changeLists(store, unitId, (tasks) =>
    tasks.filter((t) => t.getDataID() !== id),
  );
}

export function addTaskList(
  store: RecordSourceProxy,
  unitId: string,
  list: RecordProxy | null | undefined,
) {
  const unit = unitRecord(store, unitId);
  if (!unit || !list) return;
  unit.setLinkedRecords(
    [...(unit.getLinkedRecords("taskLists") ?? []), list],
    "taskLists",
  );
}

/** Take a list away; its tasks stay, on no list. */
export function removeTaskList(
  store: RecordSourceProxy,
  unitId: string,
  id: string,
) {
  const unit = unitRecord(store, unitId);
  unit?.setLinkedRecords(
    (unit.getLinkedRecords("taskLists") ?? []).filter(
      (l) => l.getDataID() !== id,
    ),
    "taskLists",
  );
  store.delete(id);
}
