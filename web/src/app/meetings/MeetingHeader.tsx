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
import MeetingForm from "./MeetingForm";
import { toggleFullScreen, useNow, useTextSize } from "./screen";
import { outlineButton } from "./styles";
import { elapsedText, timerText, whenText } from "./time";

/** A control floating over the meeting, rather than in a bar that takes space from it. */
const bubble = tw`flex h-11 min-w-11 items-center justify-center rounded-full border border-line bg-surface/90 text-ink shadow-lg backdrop-blur-sm`;

/** For what is opened from the menu to go beside. */
const ANCHOR = "--meeting-controls";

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
 * A button to start the meeting, then how long it has been going, while it is, and the
 * menu of everything to do with it, floating at the top right of what they are in.
 */
export function MeetingControls({
  meeting: meetingKey,
}: {
  meeting: MeetingHeader_meeting$key;
}) {
  const meeting = useFragment(
    graphql`
      fragment MeetingHeader_meeting on Meeting {
        startsAt
        startedAt
        finishedAt
        status
        version
        ...MeetingForm_meeting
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
  const [editing, setEditing] = useState(false);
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
      say("Meeting finished. Copy the notes from the menu.");
    });
  const copyNotes = () =>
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
          if (!data?.meeting) throw new Error("The notes couldn't be read.");
          return new Blob([data.meeting.minutes], { type: "text/plain" });
        });
      // Safari only lets a click write to the clipboard straight away, so it is given
      // the notes to wait for rather than written to once they are read.
      await Promise.all([
        reading,
        navigator.clipboard.write([
          new ClipboardItem({ "text/plain": reading }),
        ]),
      ]);
      say("Notes copied.");
    });

  const when =
    startedAt === null
      ? whenText(startsAt)
      : finishedAt === null
        ? `Started: ${whenText(startedAt)}`
        : `Finished after ${elapsedText(startedAt, finishedAt)}`;

  return (
    <div
      style={{ anchorName: ANCHOR }}
      className="absolute top-3 right-4 z-5 flex items-center gap-2"
    >
      {status === "PLANNED" && (
        <button
          type="button"
          aria-label="Start meeting"
          title="Start meeting"
          disabled={busy}
          onClick={() => void start()}
          className={cn(
            bubble,
            "cursor-pointer hover:bg-surface-raised disabled:cursor-default disabled:opacity-50",
          )}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            // Moved over a little: a triangle's middle is left of where it looks to be.
            className="ml-0.5 size-5 fill-current"
          >
            <path d="M6 3.5v17a1 1 0 0 0 1.5.86l14-8.5a1 1 0 0 0 0-1.72l-14-8.5A1 1 0 0 0 6 3.5Z" />
          </svg>
        </button>
      )}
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
        <MenuItem disabled={busy} onClick={() => void copyNotes()}>
          Copy notes
        </MenuItem>
        <MenuItem onClick={() => setEditing(true)}>Meeting details</MenuItem>
        <hr className="my-1 w-full border-0 border-t border-line-faint" />
        <MenuItem shortcut="P" onClick={openPhotos}>
          Photos
        </MenuItem>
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
      {editing && (
        <MeetingForm
          meeting={meeting}
          anchor={ANCHOR}
          onClose={() => setEditing(false)}
        />
      )}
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
