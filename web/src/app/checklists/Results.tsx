import { Suspense, useState } from "react";
import { graphql, useFragment } from "react-relay";

import LoadingIndicator from "../../components/LoadingIndicator";
import RelayErrorBoundary from "../../components/RelayErrorBoundary";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { quietButton } from "../meetings/styles";
import type { Results_runs$key } from "./__generated__/Results_runs.graphql";
import type { ResultsEarlierQuery } from "./__generated__/ResultsEarlierQuery.graphql";
import { RUNS_PAGE } from "./checklistActions";
import RunRow from "./RunRow";

/**
 * Finished runs, most recently started first, with a button for earlier ones. `runs` has
 * one more than is shown when there are any.
 */
export default function Results({
  runs: runsKey,
  unitId,
  checklistId,
}: {
  runs: Results_runs$key;
  unitId: string;
  /** Only this checklist's. */
  checklistId: string | null;
}) {
  const runs = useFragment(
    graphql`
      fragment Results_runs on ChecklistRun @relay(plural: true) {
        id
        startedAt
        ...RunRow_run
      }
    `,
    runsKey,
  );
  const [earlier, setEarlier] = useState(false);
  const shown = runs.slice(0, RUNS_PAGE);
  const last = shown.at(-1);
  return (
    <>
      <ul className="m-0 list-none p-0">
        {shown.map((run) => (
          <RunRow
            key={run.id}
            run={run}
            unitId={unitId}
            showName={!checklistId}
          />
        ))}
      </ul>
      {last &&
        runs.length > shown.length &&
        (earlier ? (
          <RelayErrorBoundary canRetry>
            <Suspense fallback={<LoadingIndicator />}>
              <Earlier
                unitId={unitId}
                checklistId={checklistId}
                startedBefore={last.startedAt}
              />
            </Suspense>
          </RelayErrorBoundary>
        ) : (
          <button
            type="button"
            className={quietButton}
            onClick={() => setEarlier(true)}
          >
            Show earlier
          </button>
        ))}
    </>
  );
}

function Earlier({
  unitId,
  checklistId,
  startedBefore,
}: {
  unitId: string;
  checklistId: string | null;
  startedBefore: number;
}) {
  const { tallyLocation } = useRetryableLazyLoadQuery<ResultsEarlierQuery>(
    graphql`
      query ResultsEarlierQuery(
        $unitId: ID!
        $checklistId: ID
        $startedBefore: Int!
        $limit: Int!
      ) @throwOnFieldError {
        tallyLocation(id: $unitId) {
          checklistRuns(
            state: FINISHED
            checklistId: $checklistId
            startedBefore: $startedBefore
            limit: $limit
          ) {
            ...Results_runs
          }
        }
      }
    `,
    { unitId, checklistId, startedBefore, limit: RUNS_PAGE + 1 },
    { fetchPolicy: "store-and-network" },
  );
  return (
    <Results
      runs={tallyLocation.checklistRuns}
      unitId={unitId}
      checklistId={checklistId}
    />
  );
}
