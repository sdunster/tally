import { graphql, useFragment } from "react-relay";

import { useNow } from "../meetings/screen";
import { outlineButton } from "../meetings/styles";
import { timeText } from "../meetings/time";
import type { ShareDetails_share$key } from "./__generated__/ShareDetails_share.graphql";
import { directionsUrl } from "./geo";
import { accuracyText, agoText, isLate, movingText } from "./shareText";

/** A member sharing their position with the unit from Locate in the app. */
export default function ShareDetails({
  share: shareKey,
}: {
  share: ShareDetails_share$key;
}) {
  const share = useFragment(
    // The position is read by directionsUrl.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment ShareDetails_share on LocationShare {
        name
        isMine
        latitude
        longitude
        accuracy
        heading
        speed
        updatedAt
        intervalSeconds
        endsAt
        visibleUntil
        active
      }
    `,
    /* eslint-enable relay/unused-fields */
    shareKey,
  );
  const now = useNow();
  const late =
    share.active && isLate(share.updatedAt, share.intervalSeconds, now);
  const moving = movingText(share.speed, share.heading);
  return (
    <div className="flex flex-col gap-3">
      <h2 className="m-0 text-xl font-semibold wrap-break-word">
        {share.name}
        {share.isMine && " (you)"}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        <li className={late ? "text-red-700 dark:text-red-400" : undefined}>
          Updated {agoText(share.updatedAt, now)} ({timeText(share.updatedAt)})
          {late && ", and late"}
        </li>
        <li>
          {share.accuracy == null
            ? "Accuracy unknown"
            : `Accurate to ${accuracyText(share.accuracy)}`}
        </li>
        {moving && <li>{moving}</li>}
        <li>
          {share.active
            ? `Sharing until ${timeText(share.endsAt)}`
            : `Stopped sharing at ${timeText(share.endsAt)}; showing until ${timeText(share.visibleUntil)}`}
        </li>
      </ul>
      {!share.isMine && (
        <a
          href={directionsUrl(share)}
          target="_blank"
          rel="noopener"
          className={`${outlineButton} self-start no-underline`}
        >
          Directions
        </a>
      )}
    </div>
  );
}
