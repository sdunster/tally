import { useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link, useNavigate, useParams } from "react-router";

import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { errorText } from "../../lib/relayErrors";
import Problem from "../documents/Problem";
import UnitPage from "../documents/UnitPage";
import { outlineButton, primaryButton } from "../meetings/styles";
import ConfirmDialog from "../photos/ConfirmDialog";
import { useRefresh } from "../tasks/useRefresh";
import type { ChecklistPage_checklist$key } from "./__generated__/ChecklistPage_checklist.graphql";
import type {
  ChecklistPageQuery,
  ChecklistPageQuery$data,
} from "./__generated__/ChecklistPageQuery.graphql";
import {
  deleteChecklist,
  justChanged,
  readPolicy,
  RUNS_PAGE,
  startChecklist,
} from "./checklistActions";
import Gone from "./Gone";
import { itemCount } from "./items";
import Results from "./Results";
import RunRow from "./RunRow";
import { sectionTitle } from "./styles";

const checklistQuery = graphql`
  query ChecklistPageQuery($id: ID!, $unitId: ID!, $limit: Int!)
  @throwOnFieldError {
    checklist(id: $id) {
      locationId
      ...ChecklistPage_checklist
    }
    tallyLocation(id: $unitId) {
      open: checklistRuns(state: IN_PROGRESS, checklistId: $id) {
        id
        ...RunRow_run
      }
      results: checklistRuns(state: FINISHED, checklistId: $id, limit: $limit) {
        ...Results_runs
      }
    }
  }
`;

/**
 * One checklist: what it is for and what it checks, with Start to work through it, and
 * the runs of it in progress and finished.
 */
export default function ChecklistPage() {
  const { checklistId = "" } = useParams();
  return (
    <UnitPage>
      {(unit) => <Loaded key={checklistId} id={checklistId} unit={unit} />}
    </UnitPage>
  );
}

interface Unit {
  id: string;
  name: string;
}

function Loaded({ id, unit }: { id: string; unit: Unit }) {
  const variables = { id, unitId: unit.id, limit: RUNS_PAGE + 1 };
  const [fetchPolicy] = useState(readPolicy);
  const { checklist, tallyLocation } =
    useRetryableLazyLoadQuery<ChecklistPageQuery>(checklistQuery, variables, {
      fetchPolicy,
    });
  useRefresh<ChecklistPageQuery>(checklistQuery, variables, { justChanged });
  return checklist?.locationId === unit.id ? (
    <Checklist checklist={checklist} runs={tallyLocation} unit={unit} />
  ) : (
    <Gone unitId={unit.id} what="checklist" />
  );
}

function Checklist({
  checklist,
  runs: { open, results },
  unit,
}: {
  checklist: ChecklistPage_checklist$key;
  runs: ChecklistPageQuery$data["tallyLocation"];
  unit: Unit;
}) {
  const c = useFragment(
    graphql`
      fragment ChecklistPage_checklist on Checklist {
        id
        # For the query above.
        # eslint-disable-next-line relay/unused-fields
        locationId
        name
        description
        items
        updatedBy
      }
    `,
    checklist,
  );
  const environment = useRelayEnvironment();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const base = `/app/u/${unit.id}/checklists`;

  const start = () => {
    setProblem(null);
    setStarting(true);
    startChecklist(environment, unit.id, c.id).then(
      (runId) => navigate(`${base}/runs/${runId}`),
      (error: unknown) => {
        setProblem(`It hasn't been started. ${errorText(error)}`);
        setStarting(false);
      },
    );
  };

  return (
    <article className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm">
        <Link to={base} className="text-ink-muted no-underline hover:underline">
          Checklists
        </Link>
      </nav>
      <div className="flex flex-wrap items-start gap-2">
        <h1 className="m-0 mr-auto min-w-0 font-title text-3xl wrap-break-word text-navy">
          {c.name}
        </h1>
        <button
          type="button"
          className={outlineButton}
          onClick={() => setDeleting(true)}
        >
          Delete
        </button>
        <Link
          to={`${base}/${c.id}/edit`}
          className={`${outlineButton} no-underline`}
        >
          Edit
        </Link>
        <button
          type="button"
          disabled={starting}
          className={`${primaryButton} border border-navy py-1.5`}
          onClick={start}
        >
          {starting ? "Starting…" : "Start"}
        </button>
      </div>
      <Problem text={problem} />
      {c.description && (
        <p className="mt-4 mb-0 wrap-break-word whitespace-pre-wrap">
          {c.description}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-8">
        {open.length > 0 && (
          <section>
            <h2 className={sectionTitle}>In progress</h2>
            <ul className="m-0 list-none p-0">
              {open.map((run) => (
                <RunRow
                  key={run.id}
                  run={run}
                  unitId={unit.id}
                  showName={false}
                />
              ))}
            </ul>
          </section>
        )}
        <section>
          <h2 className={sectionTitle}>{itemCount(c.items.length)}</h2>
          <ol className="m-0 list-none p-0">
            {c.items.map((item, i) => (
              <li
                key={i}
                className="flex gap-3 border-b border-line-faint px-3 py-2 last:border-b-0"
              >
                <span
                  aria-hidden="true"
                  className="w-6 shrink-0 text-right text-ink-muted tabular-nums"
                >
                  {i + 1}
                </span>
                <span className="min-w-0 wrap-break-word">{item}</span>
              </li>
            ))}
          </ol>
        </section>
        {results.length > 0 && (
          <section>
            <h2 className={sectionTitle}>Results</h2>
            <Results runs={results} unitId={unit.id} checklistId={c.id} />
          </section>
        )}
      </div>

      <footer className="mt-8 border-t border-line-faint pt-3 text-sm text-ink-muted">
        {c.updatedBy && <p className="m-0">Last changed by {c.updatedBy}</p>}
        <p className="m-0 mt-1">
          <Link
            to={`/app/u/${unit.id}/audit?${new URLSearchParams({ entity: c.id, label: c.name, etype: "checklist" })}`}
            className="text-navy underline"
          >
            Change history
          </Link>
        </p>
      </footer>

      {deleting && (
        <ConfirmDialog
          title={`Delete “${c.name}”?`}
          choices={[
            {
              label: "Delete",
              variant: "danger",
              run: () => deleteChecklist(environment, unit.id, c.id),
            },
          ]}
          onCancel={() => setDeleting(false)}
          onDone={() => void navigate(base)}
        >
          <p className="m-0">
            It will be removed for everyone in {unit.name}. Its results stay.
          </p>
        </ConfirmDialog>
      )}
    </article>
  );
}
