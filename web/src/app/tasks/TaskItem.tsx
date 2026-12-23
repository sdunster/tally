import { useEffect, useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link, type To } from "react-router";

import { resolveApiUrl } from "../../lib/api";
import { mutate } from "../../lib/mutate";
import { cn } from "../../lib/tw";
import { PhotoViewer } from "../meetings/PhotoViewer";
import { errorText } from "../meetings/session";
import { primaryButton } from "../meetings/styles";
import type { TaskItem_task$key } from "./__generated__/TaskItem_task.graphql";
import type { TaskItemCompleteMutation } from "./__generated__/TaskItemCompleteMutation.graphql";
import { assigneeLabel } from "./assignees";
import { dayInText, formatRecurrence, whenLabel, type TaskView } from "./dates";

/** A task in the list: complete it, or open it to read or change. */
export default function TaskItem({
  task: taskKey,
  view,
  showList,
  myId,
  to,
  say,
  onChanged,
}: {
  task: TaskItem_task$key;
  view: TaskView;
  /** Say which list it is on, where they are shown together. */
  showList: boolean;
  myId: string | null;
  to: To;
  say: (message: string) => void;
  onChanged: () => void;
}) {
  const task = useFragment(
    // Some are read by the functions in dates.ts and assignees.ts, and by PhotoViewer.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment TaskItem_task on Task {
        id
        title
        description
        open
        overdue
        overdueFrom
        dueDate
        showDate
        createdAt
        version
        list {
          id
          name
        }
        recurrence {
          every
          unit
        }
        assignedToViewer
        assigneeParties {
          kind
          id
          name
        }
        photos {
          id
          thumbUrl: url(variant: THUMB)
          fullUrl: url(variant: FULL)
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    taskKey,
  );
  const environment = useRelayEnvironment();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(false);

  // Completing a task can't be undone, so one stray click doesn't.
  useEffect(() => {
    if (!asking || busy) return;
    const timer = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(timer);
  }, [asking, busy]);

  const complete = async () => {
    setBusy(true);
    try {
      const { completeTask } = await mutate<TaskItemCompleteMutation>(
        environment,
        graphql`
          mutation TaskItemCompleteMutation($id: ID!, $expectedVersion: Int!) {
            completeTask(id: $id, expectedVersion: $expectedVersion) {
              open
              dueDate
              ...TaskItem_task
            }
          }
        `,
        { id: task.id, expectedVersion: task.version },
      );
      say(
        completeTask.open && completeTask.dueDate
          ? `Done. Next due ${dayInText(completeTask.dueDate)}.`
          : "Done.",
      );
    } catch (error) {
      say(errorText(error));
    }
    // After a failure too: someone else may have completed or changed it.
    onChanged();
    setBusy(false);
    setAsking(false);
  };

  const when = whenLabel(task, view);
  const assigned = assigneeLabel(
    task.assigneeParties,
    task.assignedToViewer,
    myId,
  );
  const details = [
    task.recurrence && formatRecurrence(task.recurrence),
    showList && task.list?.name,
  ].filter(Boolean);
  const thumb = task.photos[0]?.thumbUrl;

  return (
    <li className="flex items-start gap-3 border-b border-line-faint py-3 last:border-b-0">
      {asking ? (
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={() => void complete()}
          className={`${primaryButton} shrink-0 px-3 py-0.5`}
        >
          {busy ? "Saving…" : "Mark done?"}
        </button>
      ) : (
        <button
          type="button"
          aria-label={`Mark ${task.title} done`}
          onClick={() => setAsking(true)}
          className={cn(
            "mt-0.5 size-6 shrink-0 cursor-pointer rounded-full border-2 border-line-strong hover:border-navy",
            task.overdue && "border-red-700 dark:border-red-400",
          )}
        />
      )}
      <Link
        to={to}
        className="group min-w-0 flex-1 rounded-lg text-ink no-underline"
      >
        <span className="block text-lg/snug font-semibold wrap-break-word group-hover:underline">
          {task.title}
        </span>
        {task.description && (
          <span className="block truncate text-ink-muted">
            {task.description}
          </span>
        )}
        <span className="flex flex-wrap gap-x-4 text-sm text-ink-muted">
          {when && (
            <span
              className={cn(
                task.overdue && "font-semibold text-red-700 dark:text-red-400",
              )}
            >
              {when}
            </span>
          )}
          {assigned && (
            <span
              className={cn(task.assignedToViewer && "font-semibold text-navy")}
            >
              <span className="sr-only">Assigned to </span>
              {assigned}
            </span>
          )}
          {details.map((d) => (
            <span key={d as string}>{d}</span>
          ))}
        </span>
      </Link>
      {task.photos.length > 0 && (
        <button
          type="button"
          aria-label={
            task.photos.length === 1
              ? `Photo on ${task.title}`
              : `${task.photos.length} photos on ${task.title}`
          }
          onClick={() => setViewing(true)}
          className="relative size-14 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-surface-sunken p-0"
        >
          {thumb && (
            <img
              src={resolveApiUrl(thumb)}
              alt=""
              loading="lazy"
              className="size-full object-cover"
            />
          )}
          {task.photos.length > 1 && (
            <span className="absolute right-0.5 bottom-0.5 rounded bg-black/70 px-1 text-xs text-white">
              {task.photos.length}
            </span>
          )}
        </button>
      )}
      {viewing && (
        <PhotoViewer
          label={`Photos on ${task.title}`}
          photos={task.photos}
          onClose={() => setViewing(false)}
        />
      )}
    </li>
  );
}
