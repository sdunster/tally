import { useState } from "react";
import { graphql } from "react-relay";
import { Link } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import UnitPage from "../documents/UnitPage";
import { primaryButton } from "../meetings/styles";
import { useRefresh } from "../tasks/useRefresh";
import type { ChecklistsPageQuery } from "./__generated__/ChecklistsPageQuery.graphql";
import { justChanged, readPolicy, RUNS_PAGE } from "./checklistActions";
import { itemCount } from "./items";
import Results from "./Results";
import RunRow from "./RunRow";
import { sectionTitle } from "./styles";

const checklistsQuery = graphql`
  query ChecklistsPageQuery($unitId: ID!, $limit: Int!) @throwOnFieldError {
    tallyLocation(id: $unitId) {
      checklists {
        id
        name
        description
        items
      }
      open: checklistRuns(state: IN_PROGRESS) {
        id
        ...RunRow_run
      }
      results: checklistRuns(state: FINISHED, limit: $limit) {
        ...Results_runs
      }
    }
  }
`;

/**
 * A unit's checklists, as in the app: the runs of them in progress, the checklists, and
 * the latest results.
 */
export default function ChecklistsPage() {
  return (
    <UnitPage>
      {(unit) => <Checklists key={unit.id} unitId={unit.id} name={unit.name} />}
    </UnitPage>
  );
}

function Checklists({ unitId, name }: { unitId: string; name: string }) {
  const variables = { unitId, limit: RUNS_PAGE + 1 };
  const [fetchPolicy] = useState(readPolicy);
  const { tallyLocation } = useRetryableLazyLoadQuery<ChecklistsPageQuery>(
    checklistsQuery,
    variables,
    { fetchPolicy },
  );
  useRefresh<ChecklistsPageQuery>(checklistsQuery, variables, { justChanged });
  const { open, results } = tallyLocation;
  const checklists = [...tallyLocation.checklists].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const base = `/app/u/${unitId}/checklists`;

  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {name}
        </Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="m-0 font-title text-3xl text-navy">Checklists</h1>
        <Link
          to={`${base}/new`}
          className={`${primaryButton} ml-auto no-underline`}
        >
          New checklist
        </Link>
      </div>
      <div className="flex flex-col gap-8">
        {open.length > 0 && (
          <section>
            <h2 className={sectionTitle}>In progress</h2>
            <ul className="m-0 list-none p-0">
              {open.map((run) => (
                <RunRow key={run.id} run={run} unitId={unitId} showName />
              ))}
            </ul>
          </section>
        )}
        {checklists.length === 0 ? (
          <Muted className="py-8 text-center">
            No checklists yet. Add one, such as a vehicle pre-start.
          </Muted>
        ) : (
          <section>
            {(open.length > 0 || results.length > 0) && (
              <h2 className={sectionTitle}>All checklists</h2>
            )}
            <ul className="m-0 list-none p-0">
              {checklists.map((c) => (
                <li
                  key={c.id}
                  className="border-b border-line-faint last:border-b-0"
                >
                  <Link
                    to={`${base}/${c.id}`}
                    className="block rounded-lg px-3 py-3 text-ink no-underline hover:bg-surface-raised"
                  >
                    <span className="block text-lg/snug font-semibold wrap-break-word">
                      {c.name}
                    </span>
                    {c.description && (
                      <span className="block truncate">{c.description}</span>
                    )}
                    <span className="block text-sm text-ink-muted">
                      {itemCount(c.items.length)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {results.length > 0 && (
          <section>
            <h2 className={sectionTitle}>Results</h2>
            <Results runs={results} unitId={unitId} checklistId={null} />
          </section>
        )}
      </div>
    </div>
  );
}
