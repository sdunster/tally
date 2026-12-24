import { useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link, Navigate } from "react-router";

import Dialog from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { mutate } from "../../lib/mutate";
import { partyNames, type Party } from "../meetings/parties";
import { errorText } from "../../lib/relayErrors";
import { dateToDay } from "../meetings/time";
import type { TaskDialog_completed$key } from "./__generated__/TaskDialog_completed.graphql";
import type { TaskDialog_footer$key } from "./__generated__/TaskDialog_footer.graphql";
import type { TaskDialogDeleteMutation } from "./__generated__/TaskDialogDeleteMutation.graphql";
import type { TaskDialogQuery } from "./__generated__/TaskDialogQuery.graphql";
import { linkItems } from "./attachments";
import { dayInText } from "./dates";
import DeleteButton from "./DeleteButton";
import { unlistTask } from "./listing";
import type { List } from "./ListsDialog";
import TaskEditor from "./TaskEditor";
import { LinkRows } from "./TaskLinks";
import { PhotoStrip } from "./TaskPhotos";

interface Props {
  unitId: string;
  lists: readonly List[];
  /** The list being shown, which a new task goes on. */
  listId: string | null;
  me: Party | null;
  /** It was saved or deleted; what to say about that. */
  onDone: (message: string) => void;
}

/** One task to read or change, or a new one when there is no `taskId`. */
export default function TaskDialog({
  taskId,
  onClose,
  ...props
}: Props & { taskId: string | null; onClose: () => void }) {
  return (
    <Dialog title={taskId ? "Task" : "New task"} onClose={onClose}>
      {taskId ? (
        <Existing taskId={taskId} {...props} />
      ) : (
        <TaskEditor task={null} {...props} />
      )}
    </Dialog>
  );
}

function Existing({ taskId, ...props }: Props & { taskId: string }) {
  const [reads, setReads] = useState(0);
  const { task } = useRetryableLazyLoadQuery<TaskDialogQuery>(
    graphql`
      query TaskDialogQuery($id: ID!) {
        task(id: $id) {
          open
          locationId
          ...TaskEditor_task
          ...TaskDialog_completed
          ...TaskDialog_footer
        }
      }
    `,
    { id: taskId },
    { fetchPolicy: "network-only", fetchKey: reads },
  );
  // Whether it was open when read: completing it elsewhere mustn't take the form away.
  const [seen, setSeen] = useState({ reads, open: task?.open });
  if (seen.reads !== reads) setSeen({ reads, open: task?.open });

  if (!task) return <p className="m-0">This task has been deleted.</p>;
  // A link to it from somewhere else.
  if (task.locationId !== props.unitId)
    return (
      <Navigate to={`/app/u/${task.locationId}/tasks?task=${taskId}`} replace />
    );
  return (
    <>
      {seen.open ? (
        <TaskEditor
          key={reads}
          task={task}
          onReload={() => setReads((n) => n + 1)}
          {...props}
        />
      ) : (
        <Completed task={task} />
      )}
      <Footer task={task} unitId={props.unitId} onDone={props.onDone} />
    </>
  );
}

/** A completed task can't be changed, so it is only shown. */
function Completed({ task: taskKey }: { task: TaskDialog_completed$key }) {
  const task = useFragment(
    // Some are read by linkItems, partyNames and PhotoStrip.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment TaskDialog_completed on Task {
        title
        description
        completedAt
        completedBy
        list {
          name
        }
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
        noteIds
        notes {
          id
          title
        }
        documentIds
        documents {
          id
          title
          kind
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    taskKey,
  );
  const when =
    task.completedAt == null
      ? ""
      : ` ${dayInText(dateToDay(new Date(task.completedAt * 1000)))}`;
  const facts = [
    ["List", task.list?.name],
    ["Assigned to", partyNames(task.assigneeParties)],
  ] as const;
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-ink-muted">
        Completed{when}
        {task.completedBy && ` by ${task.completedBy}`}. It can’t be changed.
      </p>
      <h3 className="m-0 text-xl font-semibold wrap-break-word">
        {task.title}
      </h3>
      {task.description && (
        <p className="m-0 wrap-break-word whitespace-pre-wrap">
          {task.description}
        </p>
      )}
      <PhotoStrip photos={task.photos.map((p) => ({ ...p, key: p.id }))} />
      <LinkRows links={linkItems(task)} />
      {facts.map(
        ([name, value]) =>
          value && (
            <p key={name} className="m-0">
              <span className="text-ink-muted">{name}</span> {value}
            </p>
          ),
      )}
    </div>
  );
}

function Footer({
  task: taskKey,
  unitId,
  onDone,
}: {
  task: TaskDialog_footer$key;
  unitId: string;
  onDone: (message: string) => void;
}) {
  const task = useFragment(
    graphql`
      fragment TaskDialog_footer on Task {
        id
        title
        createdBy
      }
    `,
    taskKey,
  );
  const environment = useRelayEnvironment();
  const [problem, setProblem] = useState<string | null>(null);

  const remove = async () => {
    setProblem(null);
    try {
      await mutate<TaskDialogDeleteMutation>(
        environment,
        graphql`
          mutation TaskDialogDeleteMutation($id: ID!) {
            deleteTask(id: $id)
          }
        `,
        { id: task.id },
        { updater: (store) => unlistTask(store, unitId, task.id) },
      );
      onDone("Task deleted.");
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const history = new URLSearchParams({
    entity: task.id,
    label: task.title,
    etype: "task",
  });
  return (
    <footer className="mt-6 border-t border-line-faint pt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
        {task.createdBy && <span>Added by {task.createdBy}</span>}
        <Link
          to={`/app/u/${unitId}/audit?${history}`}
          className="text-navy underline"
        >
          History
        </Link>
        <div className="ml-auto text-base">
          <DeleteButton
            name={task.title}
            question="It goes for everyone at the unit."
            onDelete={remove}
          />
        </div>
      </div>
      {problem && (
        <p role="alert" className="mb-0 text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
    </footer>
  );
}
