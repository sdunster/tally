import { useState, type FormEvent } from "react";
import { graphql } from "react-relay";

import { Popover } from "../../components/ui/Dialog";
import type { TaskFormCreateMutation } from "./__generated__/TaskFormCreateMutation.graphql";
import { useMeeting } from "./MeetingContext";
import { partyInput, partyNames, toggleParty, type Party } from "./parties";
import PartyPicker from "./PartyPicker";
import { field, label, outlineButton, primaryButton } from "./styles";

/** Add a task to the unit's list. */
export default function TaskForm({
  onSaved,
  onClose,
}: {
  onSaved: (id: string, title: string) => void;
  onClose: () => void;
}) {
  const { session, run } = useMeeting();
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [parties, setParties] = useState<readonly Party[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    const worked = await run(async () => {
      const { createTask } = await session.mutate<TaskFormCreateMutation>(
        graphql`
          mutation TaskFormCreateMutation(
            $unitId: ID!
            $title: String!
            $dueDate: String
            $assigneeParties: [PartyInput!]
          ) {
            createTask(
              locationId: $unitId
              title: $title
              dueDate: $dueDate
              assigneeParties: $assigneeParties
            ) {
              id
            }
          }
        `,
        {
          unitId: session.unitId,
          title: title.trim(),
          dueDate: dueDate || null,
          assigneeParties: parties.map(partyInput),
        },
      );
      onSaved(createTask.id, title.trim());
    });
    if (worked) onClose();
    else setBusy(false);
  };

  return (
    <Popover keeps title="New task" onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <label className={label}>
          Task
          <input
            autoFocus
            className={`${field} text-lg`}
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className={label}>
          Due (hidden from the unit's list until then)
          <input
            type="date"
            className={field}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-ink-muted">For</span>
          <span>{partyNames(parties) || "The whole unit"}</span>
          <button
            type="button"
            className={`${outlineButton} py-0.5`}
            onClick={() => setChoosing((c) => !c)}
          >
            {choosing ? "Done" : "Assign"}
          </button>
        </div>
        {choosing && (
          <PartyPicker
            selected={parties}
            onPick={(p) => setParties((list) => toggleParty(list, p))}
          />
        )}
        <button
          type="submit"
          disabled={!title.trim() || busy}
          className={`${primaryButton} self-end`}
        >
          Add task
        </button>
      </form>
    </Popover>
  );
}
