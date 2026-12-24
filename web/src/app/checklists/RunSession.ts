/**
 * One open run's reads and writes. Several people may be checking items off at once, so
 * it is read again every few seconds, and:
 *
 * - a check shows at once, but they are sent one at a time, as each answer is the whole
 *   run and one that arrived late would undo the next;
 * - a read never lands on top of a change made after it was asked for.
 */
import { fetchQuery, graphql } from "react-relay";
import type { Environment, Subscription } from "relay-runtime";

import { change, listRun, unlistRun } from "./checklistActions";
import type { RunSessionDeleteMutation } from "./__generated__/RunSessionDeleteMutation.graphql";
import type { RunSessionFinishMutation } from "./__generated__/RunSessionFinishMutation.graphql";
import type { RunSessionQuery } from "./__generated__/RunSessionQuery.graphql";
import type { RunSessionSetItemMutation } from "./__generated__/RunSessionSetItemMutation.graphql";

export class RunSession {
  readonly environment: Environment;
  readonly unitId: string;
  readonly id: string;
  /** Who is checking items, to show until the API answers. */
  readonly me: string;
  private queue: Promise<unknown> = Promise.resolve();
  private changing = 0;
  private reading: Subscription | null = null;

  constructor(
    environment: Environment,
    unitId: string,
    id: string,
    me: string,
  ) {
    this.environment = environment;
    this.unitId = unitId;
    this.id = id;
    this.me = me;
  }

  /** Read the run again, unless a change is on its way, whose answer will do. */
  refresh() {
    if (this.reading || this.changing > 0) return;
    this.reading = fetchQuery<RunSessionQuery>(
      this.environment,
      graphql`
        query RunSessionQuery($id: ID!) {
          checklistRun(id: $id) {
            # For the page that shows it.
            # eslint-disable-next-line relay/must-colocate-fragment-spreads
            ...RunPage_run
          }
        }
      `,
      { id: this.id },
      { fetchPolicy: "network-only" },
    ).subscribe({
      complete: () => (this.reading = null),
      // Offline for a moment: the next one will do.
      error: () => (this.reading = null),
    });
  }

  stopReading() {
    this.reading?.unsubscribe();
    this.reading = null;
  }

  /** Do `send` once every change before it is done. */
  private async inTurn<T>(send: () => Promise<T>): Promise<T> {
    this.changing += 1;
    this.stopReading();
    const turn = this.queue.then(send);
    this.queue = turn.catch(() => {});
    let failed = false;
    try {
      return await turn;
    } catch (error) {
      failed = true;
      throw error;
    } finally {
      this.changing -= 1;
      // Someone else may have finished or deleted it: show what it is now.
      if (failed) this.refresh();
    }
  }

  async setItem(index: number, checked: boolean): Promise<void> {
    const shown = this.environment.applyUpdate({
      storeUpdater: (store) => {
        const run = store.get(this.id);
        const items = run?.getLinkedRecords("items");
        const item = items?.find((i) => i?.getValue("index") === index);
        if (!run || !items || !item || item.getValue("checked") === checked)
          return;
        item.setValue(checked, "checked");
        item.setValue(
          checked ? Math.floor(Date.now() / 1000) : null,
          "checkedAt",
        );
        item.setValue(checked ? this.me : null, "checkedBy");
        run.setValue(
          items.filter((i) => i?.getValue("checked")).length,
          "checkedCount",
        );
      },
    });
    try {
      await this.inTurn(() =>
        change<RunSessionSetItemMutation>(
          this.environment,
          graphql`
            mutation RunSessionSetItemMutation(
              $id: ID!
              $index: Int!
              $checked: Boolean!
            ) {
              setChecklistRunItem(id: $id, index: $index, checked: $checked) {
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...RunPage_run
              }
            }
          `,
          { id: this.id, index, checked },
        ),
      );
    } finally {
      shown.dispose();
    }
  }

  /** Finish it, after any checks still being sent. */
  async finish(): Promise<void> {
    await this.inTurn(() =>
      change<RunSessionFinishMutation>(
        this.environment,
        graphql`
          mutation RunSessionFinishMutation($id: ID!) {
            finishChecklistRun(id: $id) {
              # For listRun.
              # eslint-disable-next-line relay/unused-fields
              checklistId
              # eslint-disable-next-line relay/must-colocate-fragment-spreads
              ...RunPage_run
              # eslint-disable-next-line relay/must-colocate-fragment-spreads
              ...RunRow_run
            }
          }
        `,
        { id: this.id },
        {
          updater: (store) =>
            listRun(
              store,
              this.unitId,
              store.getRootField("finishChecklistRun"),
            ),
        },
      ),
    );
  }

  async remove(): Promise<void> {
    await this.inTurn(() =>
      change<RunSessionDeleteMutation>(
        this.environment,
        graphql`
          mutation RunSessionDeleteMutation($id: ID!) {
            deleteChecklistRun(id: $id)
          }
        `,
        { id: this.id },
        { updater: (store) => unlistRun(store, this.unitId, this.id) },
      ),
    );
  }
}
