import { useState, type FormEvent } from "react";
import { graphql, useFragment } from "react-relay";

import { Popover } from "../../components/ui/Dialog";
import { errorText, isConflict } from "../../lib/relayErrors";
import type { MeetingForm_meeting$key } from "./__generated__/MeetingForm_meeting.graphql";
import type {
  MeetingFormUpdateMutation,
  MeetingFormUpdateMutation$variables,
} from "./__generated__/MeetingFormUpdateMutation.graphql";
import { useMeeting } from "./MeetingContext";
import { field, label, primaryButton } from "./styles";
import { fromInput, toInput } from "./time";

type Patch = Omit<
  MeetingFormUpdateMutation$variables,
  "id" | "expectedVersion"
>;

/**
 * Change a meeting's title, description and times: when it is planned for, and once it
 * has started and finished, when it really did.
 */
export default function MeetingForm({
  meeting: meetingKey,
  anchor,
  onClose,
}: {
  meeting: MeetingForm_meeting$key;
  anchor: string;
  onClose: () => void;
}) {
  const meeting = useFragment(
    graphql`
      fragment MeetingForm_meeting on Meeting {
        id
        title
        description
        startsAt
        startedAt
        finishedAt
        version
      }
    `,
    meetingKey,
  );
  const { session } = useMeeting();
  // Only what has been typed, as text. The rest follows the meeting, and isn't sent, so
  // saving doesn't undo what someone else changed meanwhile.
  const [edits, setEdits] = useState<{ [K in keyof Patch]?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const edit = (key: keyof Patch) => (text: string) =>
    setEdits((now) => ({ ...now, [key]: text }));

  const times = [
    {
      key: "startsAt",
      name: meeting.startedAt == null ? "Starts" : "Planned start",
      at: meeting.startsAt,
    },
    { key: "startedAt", name: "Started", at: meeting.startedAt },
    { key: "finishedAt", name: "Finished", at: meeting.finishedAt },
  ] as const;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const patch: { -readonly [K in keyof Patch]: Patch[K] } = {};
    const title = edits.title?.trim();
    if (title === "") return setProblem("Give the meeting a title.");
    if (title !== undefined && title !== meeting.title) patch.title = title;
    const description = edits.description?.trim();
    if (description !== undefined && description !== meeting.description)
      patch.description = description;
    for (const { key, name, at } of times) {
      const text = edits[key];
      // The inputs have no seconds, so one put back as it was is no change.
      if (at == null || text === undefined || text === toInput(at)) continue;
      const time = fromInput(text);
      if (time === null) return setProblem(`${name} needs a date and time.`);
      patch[key] = time;
    }
    if (Object.keys(patch).length === 0) return onClose();

    setBusy(true);
    setProblem(null);
    try {
      await session.mutate<MeetingFormUpdateMutation>(
        graphql`
          mutation MeetingFormUpdateMutation(
            $id: ID!
            $expectedVersion: Int!
            $title: String
            $description: String
            $startsAt: Int
            $startedAt: Int
            $finishedAt: Int
          ) {
            updateMeeting(
              id: $id
              expectedVersion: $expectedVersion
              title: $title
              description: $description
              startsAt: $startsAt
              startedAt: $startedAt
              finishedAt: $finishedAt
            ) {
              ...MeetingForm_meeting
            }
          }
        `,
        { id: meeting.id, expectedVersion: meeting.version, ...patch },
      );
      onClose();
    } catch (error) {
      if (isConflict(error)) {
        await session.reload().catch(() => {});
        setProblem(
          "Someone else just changed this meeting. Check it and save again.",
        );
      } else setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <Popover keeps title="Meeting details" anchor={anchor} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <label className={label}>
          Title
          <input
            className={field}
            value={edits.title ?? meeting.title}
            maxLength={200}
            onChange={(e) => edit("title")(e.target.value)}
          />
        </label>
        {times.map(
          ({ key, name, at }) =>
            at != null && (
              <label key={key} className={label}>
                {name}
                <input
                  type="datetime-local"
                  className={field}
                  value={edits[key] ?? toInput(at)}
                  onChange={(e) => edit(key)(e.target.value)}
                />
              </label>
            ),
        )}
        <label className={label}>
          Description
          <textarea
            rows={3}
            className={field}
            placeholder="Where, and what it’s for"
            value={edits.description ?? meeting.description}
            maxLength={5000}
            onChange={(e) => edit("description")(e.target.value)}
          />
        </label>
        {problem && (
          <p role="alert" className="m-0 text-red-700 dark:text-red-400">
            {problem}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className={`${primaryButton} self-end`}
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
    </Popover>
  );
}
