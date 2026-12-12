import { useEffect, useState } from "react";
import { graphql, useFragment } from "react-relay";

import Dialog from "../../components/ui/Dialog";
import { cn } from "../../lib/tw";
import type { TaskRow_task$key } from "./__generated__/TaskRow_task.graphql";
import type { TaskRowAssignMutation } from "./__generated__/TaskRowAssignMutation.graphql";
import type { TaskRowCompleteMutation } from "./__generated__/TaskRowCompleteMutation.graphql";
import LinkedRow from "./LinkedRow";
import { useMeeting } from "./MeetingContext";
import { partyInput, partyNames, toggleParty, type Party } from "./parties";
import PartyPicker from "./PartyPicker";
import { outlineButton, primaryButton, quietButton } from "./styles";
import { dayTitle } from "./time";

/** A task on a topic: complete it, or say whose it is. */
export default function TaskRow({
  task: taskKey,
  topicId,
}: {
  task: TaskRow_task$key;
  topicId: string;
}) {
  const task = useFragment(
    // The parties' fields are read by the functions in parties.ts.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment TaskRow_task on Task {
        id
        title
        open
        overdue
        dueDate
        version
        recurrence {
          __typename
        }
        assigneeParties {
          kind
          id
          name
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    taskKey,
  );
  const { session, run, say } = useMeeting();
  const [assigning, setAssigning] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  // Completing a task can't be undone, so one stray click on a projector doesn't.
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(timer);
  }, [asking]);

  const complete = async () => {
    setBusy(true);
    const worked = await run(() =>
      session.mutate<TaskRowCompleteMutation>(
        graphql`
          mutation TaskRowCompleteMutation($id: ID!, $expectedVersion: Int!) {
            completeTask(id: $id, expectedVersion: $expectedVersion) {
              ...TaskRow_task
            }
          }
        `,
        { id: task.id, expectedVersion: task.version },
      ),
    );
    setBusy(false);
    setAsking(false);
    if (worked && task.recurrence) say("Done. It repeats, so it is due again.");
  };

  const assign = (parties: readonly Party[]) =>
    run(() =>
      session.mutate<TaskRowAssignMutation>(
        graphql`
          mutation TaskRowAssignMutation(
            $id: ID!
            $expectedVersion: Int!
            $assigneeParties: [PartyInput!]
          ) {
            updateTask(
              id: $id
              expectedVersion: $expectedVersion
              assigneeParties: $assigneeParties
            ) {
              ...TaskRow_task
            }
          }
        `,
        {
          id: task.id,
          expectedVersion: task.version,
          assigneeParties: parties.map(partyInput),
        },
      ),
    );

  return (
    <LinkedRow kind="Task" field="taskIds" id={task.id} topicId={topicId}>
      {asking ? (
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={() => void complete()}
          className={`${primaryButton} py-1`}
        >
          {busy ? "Saving…" : "Mark done?"}
        </button>
      ) : (
        <button
          type="button"
          role="checkbox"
          aria-checked={!task.open}
          aria-label={`${task.title}: done`}
          disabled={!task.open}
          onClick={() => setAsking(true)}
          className={cn(
            "size-6 shrink-0 cursor-pointer rounded-md border-2 border-line-strong text-base/none hover:border-navy disabled:cursor-default",
            !task.open && "border-confirm bg-confirm text-white",
          )}
        >
          {task.open ? "" : "✓"}
        </button>
      )}
      <span className={cn(!task.open && "text-ink-muted line-through")}>
        {task.title}
      </span>
      {task.dueDate && task.open && (
        <span
          className={cn(
            "text-base text-ink-muted",
            task.overdue && "font-semibold text-red-700 dark:text-red-400",
          )}
        >
          {task.overdue ? "Overdue, " : "Due "}
          {dayTitle(task.dueDate)}
        </span>
      )}
      {task.open ? (
        <button
          type="button"
          onClick={() => setAssigning(true)}
          className={`${task.assigneeParties.length ? quietButton : outlineButton} py-0.5 text-base`}
        >
          {partyNames(task.assigneeParties) || "Assign"}
        </button>
      ) : (
        <span className="text-base text-ink-muted">
          {partyNames(task.assigneeParties)}
        </span>
      )}
      {assigning && (
        <AssignDialog
          title={task.title}
          initial={task.assigneeParties}
          onSave={assign}
          onClose={() => setAssigning(false)}
        />
      )}
    </LinkedRow>
  );
}

function AssignDialog({
  title,
  initial,
  onSave,
  onClose,
}: {
  title: string;
  initial: readonly Party[];
  onSave: (parties: readonly Party[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const [parties, setParties] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={`Assign: ${title}`} onClose={onClose}>
      <PartyPicker
        selected={parties}
        onPick={(p) => setParties((list) => toggleParty(list, p))}
      />
      <div className="mt-4 flex items-center gap-4">
        <span className="min-w-0 flex-1 text-ink-muted">
          {partyNames(parties) || "The whole unit's"}
        </span>
        <button
          type="button"
          disabled={busy}
          className={primaryButton}
          onClick={async () => {
            setBusy(true);
            if (await onSave(parties)) onClose();
            else setBusy(false);
          }}
        >
          Save
        </button>
      </div>
    </Dialog>
  );
}
