import { useState } from "react";
import { fetchQuery, graphql, useFragment } from "react-relay";
import { Link } from "react-router";

import { cn } from "../../lib/tw";
import type { MeetingHeader_meeting$key } from "./__generated__/MeetingHeader_meeting.graphql";
import type { MeetingHeaderFinishMutation } from "./__generated__/MeetingHeaderFinishMutation.graphql";
import type { MeetingHeaderMinutesQuery } from "./__generated__/MeetingHeaderMinutesQuery.graphql";
import type { MeetingHeaderStartMutation } from "./__generated__/MeetingHeaderStartMutation.graphql";
import HeaderMenu, { MenuItem } from "./HeaderMenu";
import { useMeeting } from "./MeetingContext";
import { toggleFullScreen, useNow, useTextSize } from "./screen";
import { outlineButton, primaryButton } from "./styles";
import { elapsedText, whenText } from "./time";

const pill = "cursor-pointer rounded-full border px-3 py-1";

/** The bar over a meeting: when it is, starting and finishing it, and the rest. */
export default function MeetingHeader({
  meeting: meetingKey,
  otherView,
  quiet = false,
}: {
  meeting: MeetingHeader_meeting$key;
  /** Plain, over a page that shows the title and when it starts itself. */
  quiet?: boolean;
  /** The meeting's other screen, for the menu. */
  otherView: { label: string; to: string };
}) {
  const meeting = useFragment(
    graphql`
      fragment MeetingHeader_meeting on Meeting {
        title
        startsAt
        startedAt
        finishedAt
        status
        version
      }
    `,
    meetingKey,
  );
  const { title, status, version, startsAt } = meeting;
  const bar = cn(
    pill,
    quiet
      ? "border-line text-ink hover:bg-surface-raised"
      : "border-white/60 hover:bg-white/15",
  );
  const startedAt = meeting.startedAt ?? null;
  const finishedAt = meeting.finishedAt ?? null;
  const { session, run, say, openPhotos } = useMeeting();
  const now = useNow();
  const [size, setSize] = useTextSize();
  const [busy, setBusy] = useState(false);
  const variables = { id: session.meetingId, expectedVersion: version };

  const act = async (change: () => Promise<unknown>) => {
    setBusy(true);
    await run(change);
    setBusy(false);
  };
  const start = () =>
    act(() =>
      session.mutate<MeetingHeaderStartMutation>(
        graphql`
          mutation MeetingHeaderStartMutation(
            $id: ID!
            $expectedVersion: Int!
          ) {
            startMeeting(id: $id, expectedVersion: $expectedVersion) {
              ...MeetingHeader_meeting
            }
          }
        `,
        variables,
      ),
    );
  const finish = () =>
    act(async () => {
      await session.mutate<MeetingHeaderFinishMutation>(
        graphql`
          mutation MeetingHeaderFinishMutation(
            $id: ID!
            $expectedVersion: Int!
          ) {
            finishMeeting(id: $id, expectedVersion: $expectedVersion) {
              ...MeetingHeader_meeting
            }
          }
        `,
        variables,
      );
      say("Meeting finished. Copy the minutes from the menu.");
    });
  const copyMinutes = () =>
    act(async () => {
      const reading = fetchQuery<MeetingHeaderMinutesQuery>(
        session.environment,
        graphql`
          query MeetingHeaderMinutesQuery($id: ID!) {
            meeting(id: $id) {
              minutes
            }
          }
        `,
        { id: session.meetingId },
        { fetchPolicy: "network-only" },
      )
        .toPromise()
        .then((data) => {
          if (!data?.meeting) throw new Error("The minutes couldn't be read.");
          return new Blob([data.meeting.minutes], { type: "text/plain" });
        });
      // Safari only lets a click write to the clipboard straight away, so it is given
      // the minutes to wait for rather than written to once they are read.
      await Promise.all([
        reading,
        navigator.clipboard.write([
          new ClipboardItem({ "text/plain": reading }),
        ]),
      ]);
      say("Minutes copied.");
    });

  const when =
    startedAt === null
      ? whenText(startsAt)
      : finishedAt === null
        ? `Started ${elapsedText(startedAt, now)} ago`
        : `Finished after ${elapsedText(startedAt, finishedAt)}`;

  return (
    <header
      className={cn(
        "flex items-center gap-4 px-5 py-2",
        quiet ? "border-b border-line-faint" : "bg-brand text-white",
      )}
    >
      <Link
        to={`/app/u/${session.unitId}/meetings`}
        aria-label="All meetings"
        className="text-2xl/none text-inherit no-underline"
      >
        ‹
      </Link>
      {!quiet && (
        <h2 className="m-0 min-w-0 truncate text-xl font-bold">{title}</h2>
      )}
      {!(quiet && startedAt === null) && (
        <span className="whitespace-nowrap max-md:hidden">{when}</span>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {status === "PLANNED" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void start()}
            className={cn(
              primaryButton,
              "rounded-full py-1",
              !quiet && "dark:bg-white",
            )}
          >
            Start meeting
          </button>
        )}
        {status === "IN_PROGRESS" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void finish()}
            className={bar}
          >
            Finish
          </button>
        )}
        <button
          type="button"
          title="Unit photos (P)"
          onClick={openPhotos}
          className={bar}
        >
          Photos
        </button>
        <button
          type="button"
          title="Full screen (F)"
          onClick={toggleFullScreen}
          className={cn(bar, "max-md:hidden")}
        >
          Full screen
        </button>
        <HeaderMenu className={bar}>
          <div className="flex items-center gap-2 px-2">
            <span className="flex-1">Text size</span>
            <button
              type="button"
              aria-label="Smaller text"
              className={outlineButton}
              onClick={() => setSize(size - 1)}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Larger text"
              className={outlineButton}
              onClick={() => setSize(size + 1)}
            >
              +
            </button>
          </div>
          <MenuItem onClick={() => void copyMinutes()}>Copy minutes</MenuItem>
          <Link
            to={otherView.to}
            className="rounded-lg px-2 py-2 text-ink no-underline hover:bg-surface-raised"
          >
            {otherView.label}
          </Link>
          {status === "FINISHED" && (
            <MenuItem onClick={() => void start()}>Reopen meeting</MenuItem>
          )}
        </HeaderMenu>
      </div>
    </header>
  );
}
