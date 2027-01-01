import { graphql, useFragment } from "react-relay";

import type { AnswerValue_answer$key } from "./__generated__/AnswerValue_answer.graphql";
import { answerText, mapUrl, positionText } from "./words";

/** What someone answered at a step, with a map link for a position. */
export default function AnswerValue({
  answer,
}: {
  answer: AnswerValue_answer$key;
}) {
  // Used by the functions in words.ts, which the rule can't see.
  /* eslint-disable relay/unused-fields */
  const data = useFragment(
    graphql`
      fragment AnswerValue_answer on ReadinessAnswer {
        kind
        fuelLevel
        locationText
        position {
          latitude
          longitude
          accuracy
        }
        passengers
        yes
      }
    `,
    answer,
  );
  /* eslint-enable relay/unused-fields */
  const text = answerText(data);
  const { position } = data;
  return (
    <>
      {text}
      {position && (
        <>
          {text && <br />}
          <a
            href={mapUrl(position)}
            target="_blank"
            rel="noreferrer"
            className="text-navy underline"
          >
            {positionText(position)}
          </a>
        </>
      )}
    </>
  );
}
