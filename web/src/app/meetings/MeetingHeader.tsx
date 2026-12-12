import { useState } from "react";
import { fetchQuery, graphql, useFragment } from "react-relay";
import { Link } from "react-router";

import { cn, tw } from "../../lib/tw";
import type { MeetingHeader_meeting$key } from "./__generated__/MeetingHeader_meeting.graphql";
import type { MeetingHeaderFinishMutation } from "./__generated__/MeetingHeaderFinishMutation.graphql";
import type { MeetingHeaderMinutesQuery } from "./__generated__/MeetingHeaderMinutesQuery.graphql";
import type { MeetingHeaderStartMutation } from "./__generated__/MeetingHeaderStartMutation.graphql";
import HeaderMenu, { MenuItem } from "./HeaderMenu";
import { useMeeting } from "./MeetingContext";
import { toggleFullScreen, useNow, useTextSize } from "./screen";
import { outlineButton } from "./styles";
import { elapsedText, timerText, whenText } from "./time";

/** A control floating over the meeting, rather than in a bar that takes space from it. */
const bubble = tw`flex h-11 min-w-11 items-center justify-center rounded-full border border-line bg-surface/90 text-ink shadow-lg backdrop-blur-sm`;

/** Back to the unit's meetings, floating at the top left of what it is in. */
export function BackBubble() {
  const { session } = useMeeting();
  return (
    <Link
      to={`/app/u/${session.unitId}/meetings`}
      aria-label="All meetings"
      title="All meetings"
      className={cn(
        bubble,
        "absolute top-3 left-3 z-5 pb-1 text-2xl/none no-underline hover:bg-surface-raised",
      )}
    >
      ‹
    </Link>
  );
}

/**
 * How long the meeting has been going, while it is, and the menu of everything to do
 * with it, floating at the top right of what they are in.
 */
export function MeetingControls({
  meeting: meetingKey,
  otherView,
}: {
  meeting: MeetingHeader_meeting$key;
  /** The meeting's other screen, for the menu. */
  otherView: { label: string; to: string };
}) {
  const meeting = useFragment(
    graphql`
      fragment MeetingHeader_meeting on Meeting {
        startsAt
        startedAt
        finishedAt
        status
        version
      }
    `,
    meetingKey,
  );
  const { status, version, startsAt } = meeting;
  const startedAt = meeting.startedAt ?? null;
  const finishedAt = meeting.finishedAt ?? null;
  const { session, run, say, openPhotos } = useMeeting();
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
        ? `Started: ${whenText(startedAt)}`
        : `Finished after ${elapsedText(startedAt, finishedAt)}`;

  return (
    <div className="absolute top-3 right-4 z-5 flex items-center gap-2">
      {status === "IN_PROGRESS" && startedAt !== null && (
        <Timer startedAt={startedAt} />
      )}
      <HeaderMenu
        className={cn(
          bubble,
          "cursor-pointer text-2xl/none hover:bg-surface-raised",
        )}
      >
        <p className="m-0 px-2 py-1 text-sm text-ink-muted">{when}</p>
        {status === "PLANNED" && (
          <MenuItem disabled={busy} onClick={() => void start()}>
            Start meeting
          </MenuItem>
        )}
        {status === "IN_PROGRESS" && (
          <MenuItem disabled={busy} onClick={() => void finish()}>
            Finish meeting
          </MenuItem>
        )}
        {status === "FINISHED" && (
          <MenuItem disabled={busy} onClick={() => void start()}>
            Reopen meeting
          </MenuItem>
        )}
        <MenuItem disabled={busy} onClick={() => void copyMinutes()}>
          Copy minutes
        </MenuItem>
        <hr className="my-1 w-full border-0 border-t border-line-faint" />
        <MenuItem shortcut="P" onClick={openPhotos}>
          Photos
        </MenuItem>
        <Link
          to={otherView.to}
          className="rounded-lg px-2 py-2 text-ink no-underline hover:bg-surface-raised"
        >
          {otherView.label}
        </Link>
        <MenuItem
          shortcut="F"
          onClick={toggleFullScreen}
          className="max-md:hidden"
        >
          Full screen
        </MenuItem>
        <div className="flex items-center gap-2 px-2 py-1">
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
      </HeaderMenu>
    </div>
  );
}

/** On its own, so only it is drawn again each second. */
function Timer({ startedAt }: { startedAt: number }) {
  const now = useNow();
  return (
    <span
      role="timer"
      title={`Going for ${elapsedText(startedAt, now)}`}
      className={cn(bubble, "px-4 text-lg font-semibold tabular-nums")}
    >
      {timerText(startedAt, now)}
    </span>
  );
}
