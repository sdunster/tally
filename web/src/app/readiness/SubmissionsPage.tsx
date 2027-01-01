import { graphql } from "react-relay";
import { Link, useSearchParams } from "react-router";

import { Muted } from "../../components/ui/Muted";
import TextInput from "../../components/ui/TextInput";
import { Button } from "../../components/ui/Button";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { whenText } from "../meetings/time";
import type { SubmissionsPageQuery } from "./__generated__/SubmissionsPageQuery.graphql";
import { selectClass } from "./styles";
import { useInstanceId } from "./useInstance";
import { problemsText } from "./words";

/** Every submitted check, newest first. The filters and the page live in the URL. */
export default function SubmissionsPage() {
  const instanceId = useInstanceId();
  const [params, setParams] = useSearchParams();
  const classId = params.get("class") || null;
  const identifier = params.get("id") || null;
  const withProblems = params.get("problems") === "1";
  const after = params.get("after");

  const data = useRetryableLazyLoadQuery<SubmissionsPageQuery>(
    graphql`
      query SubmissionsPageQuery(
        $instanceId: ID!
        $classId: ID
        $identifier: String
        $withProblems: Boolean
        $after: String
      ) @throwOnFieldError {
        readinessClasses(instanceId: $instanceId) {
          id
          name
        }
        readinessSubmissions(
          instanceId: $instanceId
          classId: $classId
          equipmentIdentifier: $identifier
          withProblems: $withProblems
          after: $after
        ) {
          nextCursor
          submissions {
            id
            className
            checkName
            equipmentIdentifier
            personName
            createdAt
            problemCount
            staysOnline
          }
        }
      }
    `,
    { instanceId, classId, identifier, withProblems, after },
    { fetchPolicy: "store-and-network" },
  );
  const { submissions, nextCursor } = data.readinessSubmissions;

  /** Any change of filter goes back to the newest. */
  const withParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.delete("after");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next;
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-ink-muted">
          Equipment
          <select
            className={selectClass}
            value={classId ?? ""}
            onChange={(e) =>
              setParams(withParams({ class: e.target.value || null }))
            }
          >
            <option value="">All types</option>
            {data.readinessClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("id");
            setParams(withParams({ id: String(value).trim() || null }));
          }}
        >
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            Call sign
            <TextInput
              key={identifier}
              name="id"
              width="auto"
              defaultValue={identifier ?? ""}
            />
          </label>
          <Button type="submit" variant="secondary">
            Find
          </Button>
        </form>
        <label className="flex items-center gap-2 py-2">
          <input
            type="checkbox"
            checked={withProblems}
            onChange={(e) =>
              setParams(withParams({ problems: e.target.checked ? "1" : null }))
            }
          />
          Only with problems
        </label>
      </div>

      {submissions.length === 0 ? (
        <p>No checks found.</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-black/10 p-0 dark:divide-white/10">
          {submissions.map((s) => (
            <li key={s.id}>
              <Link
                to={`/app/readiness/submissions/${s.id}`}
                className="flex flex-wrap items-baseline gap-x-4 py-3 text-ink no-underline hover:bg-black/5 dark:hover:bg-white/5"
              >
                <span className="min-w-28 text-lg font-semibold text-navy">
                  {s.equipmentIdentifier}
                </span>
                <span className="flex-1 basis-64">
                  {s.checkName}
                  <Muted className="m-0 text-sm">
                    {s.className}, by {s.personName}, {whenText(s.createdAt)}
                  </Muted>
                </span>
                <Outcome {...s} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 flex gap-4">
        {after && (
          <Link
            to={{ search: withParams({}).toString() }}
            className="text-navy underline"
          >
            Back to the newest
          </Link>
        )}
        {nextCursor && (
          <Link
            to={{ search: withParams({ after: nextCursor }).toString() }}
            className="ml-auto text-navy underline"
          >
            Older
          </Link>
        )}
      </div>
    </>
  );
}

function Outcome({
  problemCount,
  staysOnline,
}: {
  problemCount: number;
  staysOnline: boolean | null | undefined;
}) {
  return (
    <span
      className={
        problemCount ? "font-semibold text-red-700 dark:text-red-400" : ""
      }
    >
      {problemsText(problemCount)}
      {staysOnline === false && ", offline"}
    </span>
  );
}
