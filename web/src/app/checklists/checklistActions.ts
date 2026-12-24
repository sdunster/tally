/**
 * Changes to a unit's checklists and their runs. Each updates the lists already in the
 * store itself, as the API reads them from an index that can lag a write by a moment.
 */
import { fetchQuery, graphql } from "react-relay";
import type {
  Environment,
  FetchPolicy,
  GraphQLTaggedNode,
  MutationParameters,
  RecordProxy,
  RecordSourceProxy,
} from "relay-runtime";

import { mutate, type MutateConfig } from "../../lib/mutate";
import { isConflict } from "../../lib/relayErrors";
import type { checklistActionsCreateMutation } from "./__generated__/checklistActionsCreateMutation.graphql";
import type { checklistActionsDeleteMutation } from "./__generated__/checklistActionsDeleteMutation.graphql";
import type { checklistActionsLatestQuery } from "./__generated__/checklistActionsLatestQuery.graphql";
import type { checklistActionsStartMutation } from "./__generated__/checklistActionsStartMutation.graphql";
import type { checklistActionsUpdateMutation } from "./__generated__/checklistActionsUpdateMutation.graphql";

/** What the editor changes. */
export interface Fields {
  readonly name: string;
  readonly description: string;
  readonly items: readonly string[];
}

/** Those fields as the API last had them, and the version they were at. */
export interface Saved extends Fields {
  readonly version: number;
}

export type SaveResult =
  | { type: "saved" }
  /** Someone else changed it first: what it is now. */
  | { type: "conflict"; latest: Saved };

export const sameFields = (a: Fields, b: Fields) =>
  a.name === b.name &&
  a.description === b.description &&
  a.items.length === b.items.length &&
  a.items.every((item, i) => item === b.items[i]);

/** How many finished runs are shown at a time. One more is asked for, to know if there are more. */
export const RUNS_PAGE = 20;

const SETTLE_MS = 2_500;
let lastWrite = -Infinity;

/** Whether something was changed so recently that a list read now might not have it. */
export const justChanged = () => Date.now() - lastWrite < SETTLE_MS;

/** How a page should read: from the store just after a change, or it could go back. */
export const readPolicy = (): FetchPolicy =>
  justChanged() ? "store-or-network" : "store-and-network";

/** Send a change, remembering when it was made. */
export async function change<T extends MutationParameters>(
  environment: Environment,
  mutation: GraphQLTaggedNode,
  variables: T["variables"],
  config?: MutateConfig<T>,
): Promise<T["response"]> {
  try {
    return await mutate<T>(environment, mutation, variables, config);
  } finally {
    lastWrite = Date.now();
  }
}

const without = (id: string) => (rows: RecordProxy[]) =>
  rows.filter((r) => r.getDataID() !== id);

/** With a run put where it goes: the most recently started is first. */
const withRun = (run: RecordProxy) => (rows: RecordProxy[]) =>
  [run, ...without(run.getDataID())(rows)].sort(
    (a, b) => Number(b.getValue("startedAt")) - Number(a.getValue("startedAt")),
  );

function changeRuns(
  store: RecordSourceProxy,
  unitId: string,
  checklistId: unknown,
  state: "IN_PROGRESS" | "FINISHED",
  edit: (rows: RecordProxy[]) => RecordProxy[],
) {
  const unit = store.get(unitId);
  // The whole unit's list, and the checklist's own.
  for (const own of [{}, { checklistId: String(checklistId) }]) {
    const args = {
      state,
      ...own,
      ...(state === "FINISHED" && { limit: RUNS_PAGE + 1 }),
    };
    const rows = unit?.getLinkedRecords("checklistRuns", args);
    if (rows)
      unit?.setLinkedRecords(
        edit(rows.filter((r) => r != null)),
        "checklistRuns",
        args,
      );
  }
}

/** Put a run in the lists it belongs in now, and take it out of the other. */
export function listRun(
  store: RecordSourceProxy,
  unitId: string,
  run: RecordProxy | null | undefined,
) {
  if (!run) return;
  const checklistId = run.getValue("checklistId");
  const finished = run.getValue("finished") === true;
  const [to, from] = finished
    ? (["FINISHED", "IN_PROGRESS"] as const)
    : (["IN_PROGRESS", "FINISHED"] as const);
  changeRuns(store, unitId, checklistId, to, withRun(run));
  changeRuns(store, unitId, checklistId, from, without(run.getDataID()));
}

export function unlistRun(
  store: RecordSourceProxy,
  unitId: string,
  id: string,
) {
  const checklistId = store.get(id)?.getValue("checklistId");
  changeRuns(store, unitId, checklistId, "IN_PROGRESS", without(id));
  changeRuns(store, unitId, checklistId, "FINISHED", without(id));
}

function changeChecklists(
  store: RecordSourceProxy,
  unitId: string,
  edit: (rows: RecordProxy[]) => RecordProxy[],
) {
  const unit = store.get(unitId);
  const rows = unit?.getLinkedRecords("checklists");
  if (rows)
    unit?.setLinkedRecords(edit(rows.filter((r) => r != null)), "checklists");
}

const input = ({ name, description, items }: Fields) => ({
  name,
  description: description || null,
  items,
});

export async function createChecklist(
  environment: Environment,
  unitId: string,
  fields: Fields,
): Promise<string> {
  const { createChecklist } = await change<checklistActionsCreateMutation>(
    environment,
    graphql`
      mutation checklistActionsCreateMutation(
        $unitId: ID!
        $name: String!
        $description: String
        $items: [String!]!
      ) {
        createChecklist(
          locationId: $unitId
          name: $name
          description: $description
          items: $items
        ) {
          id
          ...ChecklistPage_checklist
        }
      }
    `,
    { unitId, ...input(fields) },
    {
      updater: (store) => {
        const row = store.getRootField("createChecklist");
        if (row) changeChecklists(store, unitId, (rows) => [...rows, row]);
      },
    },
  );
  return createChecklist.id;
}

/** Save an edit made to version `expectedVersion`, unless someone else has changed it. */
export async function saveChecklist(
  environment: Environment,
  id: string,
  expectedVersion: number,
  fields: Fields,
): Promise<SaveResult> {
  try {
    await change<checklistActionsUpdateMutation>(
      environment,
      graphql`
        mutation checklistActionsUpdateMutation(
          $id: ID!
          $expectedVersion: Int!
          $name: String!
          $description: String
          $items: [String!]!
        ) {
          updateChecklist(
            id: $id
            expectedVersion: $expectedVersion
            name: $name
            description: $description
            items: $items
          ) {
            id
            ...ChecklistPage_checklist
          }
        }
      `,
      { id, expectedVersion, ...input(fields) },
    );
    return { type: "saved" };
  } catch (error) {
    if (!isConflict(error)) throw error;
  }
  const data = await fetchQuery<checklistActionsLatestQuery>(
    environment,
    graphql`
      query checklistActionsLatestQuery($id: ID!) @throwOnFieldError {
        checklist(id: $id) {
          name
          description
          items
          version
        }
      }
    `,
    { id },
    { fetchPolicy: "network-only" },
  ).toPromise();
  if (!data?.checklist) throw new Error("This checklist has been deleted.");
  const { name, description, items, version } = data.checklist;
  return {
    type: "conflict",
    latest: { name, description: description ?? "", items, version },
  };
}

export async function deleteChecklist(
  environment: Environment,
  unitId: string,
  id: string,
) {
  await change<checklistActionsDeleteMutation>(
    environment,
    graphql`
      mutation checklistActionsDeleteMutation($id: ID!) {
        deleteChecklist(id: $id)
      }
    `,
    { id },
    { updater: (store) => changeChecklists(store, unitId, without(id)) },
  );
}

/** Start working through a checklist. Returns the new run's ID. */
export async function startChecklist(
  environment: Environment,
  unitId: string,
  checklistId: string,
): Promise<string> {
  const { startChecklist } = await change<checklistActionsStartMutation>(
    environment,
    graphql`
      mutation checklistActionsStartMutation($checklistId: ID!) {
        startChecklist(checklistId: $checklistId) {
          id
          # For listRun.
          # eslint-disable-next-line relay/unused-fields
          checklistId
          ...RunPage_run
          ...RunRow_run
        }
      }
    `,
    { checklistId },
    {
      updater: (store) =>
        listRun(store, unitId, store.getRootField("startChecklist")),
    },
  );
  return startChecklist.id;
}
