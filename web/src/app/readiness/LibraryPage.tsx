import { graphql } from "react-relay";
import { Link } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { dateToDay, dayTitle } from "../meetings/time";
import type { LibraryPageQuery } from "./__generated__/LibraryPageQuery.graphql";
import { cardClass } from "./styles";
import { useInstance, useInstanceId } from "./useInstance";

/** Every type of equipment and its checks, to read. They're changed through MCP. */
export default function LibraryPage() {
  const { search } = useInstance();
  const instanceId = useInstanceId();
  const { readinessClasses } = useRetryableLazyLoadQuery<LibraryPageQuery>(
    graphql`
      query LibraryPageQuery($instanceId: ID!) @throwOnFieldError {
        readinessClasses(instanceId: $instanceId) {
          id
          name
          description
          checks {
            id
            name
            description
            stepCount
            version
            updatedAt
          }
        }
      }
    `,
    { instanceId },
    { fetchPolicy: "store-and-network" },
  );
  return (
    <>
      <Muted className="mt-0 mb-6">
        To change a check, ask an AI assistant that's connected to Tally, such
        as Claude. Its address is <code>{`${window.location.origin}/mcp`}</code>
        .
      </Muted>
      {readinessClasses.length === 0 && <p>There are no checks yet.</p>}
      <div className="flex flex-col gap-6">
        {readinessClasses.map((c) => (
          <section key={c.id} className={cardClass}>
            <div className="flex flex-wrap items-baseline gap-x-4">
              <h2 className="m-0 text-xl font-semibold">{c.name}</h2>
              <Link
                to={`/app/readiness/qr${search}&class=${encodeURIComponent(c.id)}`}
                className="ml-auto text-navy underline"
              >
                Make a QR code
              </Link>
            </div>
            {c.description && (
              <Muted className="mt-1 mb-0">{c.description}</Muted>
            )}
            {c.checks.length === 0 && (
              <Muted className="mt-4 mb-0">No checks yet.</Muted>
            )}
            <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
              {c.checks.map((check) => (
                <li key={check.id}>
                  <Link
                    to={`/app/readiness/checks/${check.id}${search}`}
                    className="text-lg text-navy underline"
                  >
                    {check.name}
                  </Link>
                  {check.description && (
                    <p className="m-0">{check.description}</p>
                  )}
                  <Muted className="m-0 text-sm">
                    {check.stepCount} {check.stepCount === 1 ? "step" : "steps"}
                    , version {check.version}, changed{" "}
                    {dayTitle(dateToDay(new Date(check.updatedAt * 1000)))}
                  </Muted>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
