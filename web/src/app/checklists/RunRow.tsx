import { graphql, useFragment } from "react-relay";
import { Link } from "react-router";

import type { RunRow_run$key } from "./__generated__/RunRow_run.graphql";
import { allChecked, doneBy, progressLabel } from "./runs";
import StateIcon from "./StateIcon";
import { cautionText } from "./styles";

/** One run in a list: how far through it is, and who started or finished it. */
export default function RunRow({
  run: runKey,
  unitId,
  showName,
}: {
  run: RunRow_run$key;
  unitId: string;
  /** Say which checklist it is of, where they are shown together. */
  showName: boolean;
}) {
  const run = useFragment(
    // The counts are read by the functions in runs.ts.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment RunRow_run on ChecklistRun {
        id
        name
        itemCount
        checkedCount
        startedAt
        startedBy
        finished
        finishedAt
        finishedBy
      }
    `,
    /* eslint-enable relay/unused-fields */
    runKey,
  );
  const missed = run.finished && !allChecked(run);
  const progress = progressLabel(run);
  return (
    <li className="border-b border-line-faint last:border-b-0">
      <Link
        to={`/app/u/${unitId}/checklists/runs/${run.id}`}
        className="flex items-center gap-3 rounded-lg px-3 py-3 text-ink no-underline hover:bg-surface-raised"
      >
        <StateIcon
          state={!run.finished ? "open" : missed ? "missed" : "done"}
        />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold wrap-break-word">
            {showName ? run.name : progress}
          </span>
          <span className="block text-sm text-ink-muted">
            {showName && (
              <>
                <span className={missed ? cautionText : undefined}>
                  {progress}
                </span>
                {" · "}
              </>
            )}
            {run.finished
              ? doneBy(
                  "Finished",
                  run.finishedBy,
                  run.finishedAt ?? run.startedAt,
                )
              : doneBy("Started", run.startedBy, run.startedAt)}
          </span>
        </span>
      </Link>
    </li>
  );
}
