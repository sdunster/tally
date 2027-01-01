import { graphql } from "react-relay";
import { Link, useParams } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import NotFound from "../NotFound";
import type { CheckPageQuery } from "./__generated__/CheckPageQuery.graphql";
import MediaList from "./MediaList";
import { cardClass } from "./styles";
import { useInstance } from "./useInstance";
import { ASKS } from "./words";

/** One check, as it is now: what people see at each step. */
export default function CheckPage() {
  const { checkId = "" } = useParams();
  const { search } = useInstance();
  const { readinessCheck: check } = useRetryableLazyLoadQuery<CheckPageQuery>(
    graphql`
      query CheckPageQuery($id: ID!) @throwOnFieldError {
        readinessCheck(id: $id) {
          name
          description
          version
          steps {
            id
            title
            body
            reportProblem
            question {
              kind
              prompt
              required
            }
            media {
              ...MediaList_media
            }
          }
        }
      }
    `,
    { id: checkId },
    // Links to videos last an hour.
    { fetchPolicy: "store-and-network" },
  );
  if (!check) return <NotFound />;
  return (
    <>
      <nav className="mb-2 text-sm">
        <Link
          to={`/app/readiness${search}`}
          className="text-ink-muted no-underline hover:underline"
        >
          Library
        </Link>
      </nav>
      <h2 className="m-0 text-2xl font-semibold">{check.name}</h2>
      {check.description && <p className="mt-1 mb-0">{check.description}</p>}
      <Muted className="mt-1 mb-6 text-sm">Version {check.version}</Muted>
      <ol className="m-0 flex list-none flex-col gap-4 p-0">
        {check.steps.map((step, i) => (
          <li key={step.id} className={cardClass}>
            <h3 className="m-0 text-lg font-semibold">
              {i + 1}. {step.title}
            </h3>
            {step.body && (
              <p className="mt-2 mb-0 whitespace-pre-line">{step.body}</p>
            )}
            <MediaList media={step.media} />
            {step.question && (
              <Muted className="mt-3 mb-0">
                {ASKS[step.question.kind] ?? "Asks a question"}
                {step.question.prompt && `: “${step.question.prompt}”`}
                {!step.question.required && " (optional)"}
              </Muted>
            )}
            {!step.reportProblem && (
              <Muted className="mt-3 mb-0">
                Problems can't be reported at this step.
              </Muted>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}
