import { graphql } from "react-relay";
import { Link, useParams } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { whenText } from "../meetings/time";
import NotFound from "../NotFound";
import type { SubmissionPageQuery } from "./__generated__/SubmissionPageQuery.graphql";
import AnswerValue from "./AnswerValue";
import MediaList from "./MediaList";
import { cardClass } from "./styles";
import { problemsText } from "./words";

/**
 * One submitted check, with the steps as the person saw them. Its address is for good:
 * emails link to it.
 */
export default function SubmissionPage() {
  const { submissionId = "" } = useParams();
  const { readinessSubmission: s } =
    useRetryableLazyLoadQuery<SubmissionPageQuery>(
      graphql`
        query SubmissionPageQuery($id: ID!) @throwOnFieldError {
          readinessSubmission(id: $id) {
            instanceId
            className
            checkName
            checkVersion
            equipmentIdentifier
            personName
            personEmail
            createdAt
            staysOnline
            answers {
              stepId
              ...AnswerValue_answer
            }
            problems {
              stepId
              description
              media {
                ...MediaList_media
              }
            }
            steps {
              id
              title
              body
              question {
                prompt
              }
              media {
                ...MediaList_media
              }
            }
          }
        }
      `,
      { id: submissionId },
      // Links to videos last an hour.
      { fetchPolicy: "store-and-network" },
    );
  if (!s) return <NotFound />;

  const title = new Map(s.steps.map((step) => [step.id, step.title]));
  return (
    <>
      <nav className="mb-2 text-sm print:hidden">
        <Link
          to={`/app/readiness/submissions?instance=${encodeURIComponent(s.instanceId)}`}
          className="text-ink-muted no-underline hover:underline"
        >
          Submissions
        </Link>
      </nav>
      <h2 className="m-0 text-2xl font-semibold">
        {s.equipmentIdentifier}: {s.checkName}
      </h2>
      <p className="mt-1 mb-0">{s.className}</p>
      <p className="mt-1 mb-6">
        {s.personName} (
        <a href={`mailto:${s.personEmail}`} className="text-navy underline">
          {s.personEmail}
        </a>
        ), {whenText(s.createdAt)}
      </p>

      <section className={cardClass}>
        <h3 className="m-0 text-xl font-semibold">
          {problemsText(s.problems.length)}
        </h3>
        {s.staysOnline != null && (
          <p className="mt-1 mb-0">
            {s.staysOnline
              ? "They said it can stay online."
              : "They said it can't stay online."}
          </p>
        )}
        {s.problems.map((p) => (
          <div key={p.stepId} className="mt-4">
            <p className="m-0 font-semibold">{title.get(p.stepId)}</p>
            <p className="m-0 whitespace-pre-line">{p.description}</p>
            <MediaList media={p.media} />
          </div>
        ))}
      </section>

      {s.answers.length > 0 && (
        <section className={`${cardClass} mt-4`}>
          <h3 className="m-0 text-xl font-semibold">Answers</h3>
          <dl className="m-0 mt-3 flex flex-col gap-3">
            {s.answers.map((a) => (
              <div key={a.stepId}>
                <dt className="font-semibold">
                  {s.steps.find((step) => step.id === a.stepId)?.question
                    ?.prompt ?? title.get(a.stepId)}
                </dt>
                <dd className="m-0">
                  <AnswerValue answer={a} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <details className={`${cardClass} mt-4`}>
        <summary className="cursor-pointer text-xl font-semibold">
          The {s.steps.length} steps they went through
        </summary>
        <Muted className="mt-1 mb-0 text-sm">
          As they were then: version {s.checkVersion} of the check.
        </Muted>
        <ol className="m-0 mt-3 flex list-none flex-col gap-4 p-0">
          {s.steps.map((step, i) => (
            <li key={step.id}>
              <p className="m-0 font-semibold">
                {i + 1}. {step.title}
              </p>
              {step.body && (
                <p className="m-0 whitespace-pre-line">{step.body}</p>
              )}
              <MediaList media={step.media} />
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}
