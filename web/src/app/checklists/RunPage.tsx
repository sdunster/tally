import { useEffect, useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link, useNavigate, useParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { errorText } from "../../lib/relayErrors";
import { cn } from "../../lib/tw";
import UnitPage from "../documents/UnitPage";
import Message from "../meetings/Message";
import { useMessage, usePolling } from "../meetings/screen";
import { outlineButton, primaryButton } from "../meetings/styles";
import ConfirmDialog from "../photos/ConfirmDialog";
import type {
  RunPage_run$data,
  RunPage_run$key,
} from "./__generated__/RunPage_run.graphql";
import type { RunPageQuery } from "./__generated__/RunPageQuery.graphql";
import Gone from "./Gone";
import {
  allChecked,
  byLine,
  doneBy,
  progressLabel,
  uncheckedWarning,
} from "./runs";
import { RunSession } from "./RunSession";
import StateIcon from "./StateIcon";
import { cautionText } from "./styles";

/**
 * One run of a checklist. In progress, anyone at the unit can check items off and finish
 * it; finished, it is the result: what was checked, by whom and when.
 */
export default function RunPage() {
  const { runId = "" } = useParams();
  return (
    <UnitPage>
      {(unit) => <Loaded key={runId} id={runId} unit={unit} />}
    </UnitPage>
  );
}

interface Unit {
  id: string;
  name: string;
}

function Loaded({ id, unit }: { id: string; unit: Unit }) {
  const environment = useRelayEnvironment();
  const { name } = useViewer();
  const [session] = useState(
    () => new RunSession(environment, unit.id, id, name),
  );
  const { checklistRun } = useRetryableLazyLoadQuery<RunPageQuery>(
    graphql`
      query RunPageQuery($id: ID!) @throwOnFieldError {
        checklistRun(id: $id) {
          locationId
          ...RunPage_run
        }
      }
    `,
    { id },
    // The session reads it again: a read of this query's own could undo a check.
    { fetchPolicy: "store-or-network" },
  );
  useEffect(() => session.refresh(), [session]);
  return checklistRun?.locationId === unit.id ? (
    <Run run={checklistRun} unit={unit} session={session} />
  ) : (
    <Gone unitId={unit.id} what="checklist run" />
  );
}

function Run({
  run: runKey,
  unit,
  session,
}: {
  run: RunPage_run$key;
  unit: Unit;
  session: RunSession;
}) {
  const run = useFragment(
    graphql`
      fragment RunPage_run on ChecklistRun {
        id
        checklistId
        # For the query above.
        # eslint-disable-next-line relay/unused-fields
        locationId
        name
        itemCount
        checkedCount
        startedAt
        startedBy
        finished
        finishedAt
        finishedBy
        items {
          index
          text
          checked
          checkedAt
          checkedBy
        }
      }
    `,
    runKey,
  );
  const navigate = useNavigate();
  const [message, say] = useMessage();
  const [asking, setAsking] = useState<"finish" | "delete" | null>(null);
  usePolling(session, !run.finished);

  const base = `/app/u/${unit.id}/checklists`;
  const missed = run.finished && !allChecked(run);
  const percent = run.itemCount ? (run.checkedCount / run.itemCount) * 100 : 0;
  const toggle = (index: number, checked: boolean) => {
    session
      .setItem(index, checked)
      .catch((error: unknown) =>
        say(
          `Couldn't ${checked ? "check" : "clear"} the item. ${errorText(error)}`,
        ),
      );
  };

  return (
    <article className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm text-ink-muted">
        <Link to={base} className="text-ink-muted no-underline hover:underline">
          Checklists
        </Link>
        {" / "}
        <Link
          to={`${base}/${run.checklistId}`}
          className="text-ink-muted no-underline hover:underline"
        >
          {run.name}
        </Link>
      </nav>
      <div className="flex flex-wrap items-start gap-2">
        <h1 className="m-0 mr-auto min-w-0 font-title text-3xl wrap-break-word text-navy">
          {run.name}
        </h1>
        <button
          type="button"
          className={outlineButton}
          onClick={() => setAsking("delete")}
        >
          {run.finished ? "Delete result" : "Delete run"}
        </button>
      </div>

      {/* Stays in view while working down a long list. */}
      <div className="sticky top-0 z-10 mt-2 border-b border-line bg-surface py-3">
        <div className="flex items-baseline justify-between gap-4">
          <span role="status" className="text-lg font-semibold">
            {progressLabel(run)}
          </span>
          <span
            className={cn(
              "text-sm font-semibold",
              run.finished ? "text-confirm dark:text-green-400" : "text-navy",
              missed && cautionText,
            )}
          >
            {run.finished ? "Finished" : "In progress"}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
          <div
            className={cn(
              "h-full rounded-full transition-[width] motion-reduce:transition-none",
              run.finished ? "bg-confirm" : "bg-navy",
              missed && "bg-amber-600",
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
      <p className="mt-2 mb-0 text-sm text-ink-muted">
        {doneBy("Started", run.startedBy, run.startedAt)}
        {run.finishedAt != null && (
          <>
            <br />
            {doneBy("Finished", run.finishedBy, run.finishedAt)}
          </>
        )}
      </p>

      <ul className="m-0 mt-4 list-none p-0">
        {run.items.map((item) => (
          <li
            key={item.index}
            className="border-b border-line-faint last:border-b-0"
          >
            {run.finished ? (
              <div className="flex items-center gap-4 px-3 py-3">
                <StateIcon state={item.checked ? "done" : "missed"} />
                <ItemText item={item} finished />
              </div>
            ) : (
              <label className="flex cursor-pointer items-center gap-4 rounded-lg px-3 py-3 select-none hover:bg-surface-raised">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => toggle(item.index, e.target.checked)}
                  className="size-6 shrink-0 cursor-pointer accent-confirm"
                />
                <ItemText item={item} finished={false} />
              </label>
            )}
          </li>
        ))}
      </ul>

      {!run.finished && (
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            className={primaryButton}
            onClick={() => setAsking("finish")}
          >
            Finish
          </button>
        </div>
      )}

      {asking === "finish" && !run.finished && (
        <ConfirmDialog
          title={`Finish “${run.name}”?`}
          choices={[{ label: "Finish", run: () => session.finish() }]}
          onCancel={() => setAsking(null)}
          onDone={() => setAsking(null)}
        >
          <p className="m-0">
            {uncheckedWarning(run)} Once it's finished it can't be changed.
          </p>
        </ConfirmDialog>
      )}
      {asking === "delete" && (
        <ConfirmDialog
          title={run.finished ? "Delete this result?" : "Delete this run?"}
          choices={[
            {
              label: "Delete",
              variant: "danger",
              run: () => session.remove(),
            },
          ]}
          onCancel={() => setAsking(null)}
          onDone={() => void navigate(base)}
        >
          <p className="m-0">It will be removed for everyone in {unit.name}.</p>
        </ConfirmDialog>
      )}
      <Message text={message} />
    </article>
  );
}

function ItemText({
  item,
  finished,
}: {
  item: RunPage_run$data["items"][number];
  finished: boolean;
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-lg/snug wrap-break-word">{item.text}</span>
      {item.checked && item.checkedAt != null ? (
        <span className="block text-sm text-ink-muted">
          {byLine(item.checkedBy, item.checkedAt)}
        </span>
      ) : (
        finished && (
          <span className={`block text-sm ${cautionText}`}>Not checked</span>
        )
      )}
    </span>
  );
}
