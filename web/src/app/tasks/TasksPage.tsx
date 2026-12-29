import { useState } from "react";
import { graphql } from "react-relay";
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";

import { useViewer } from "../../auth/useViewer";
import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { toPlainText } from "@tally/core/markdown";
import { cn } from "../../lib/tw";
import DocumentViewer from "../meetings/DocumentViewer";
import Message from "../meetings/Message";
import type { Party } from "../meetings/parties";
import { useMessage } from "../meetings/screen";
import { primaryButton, quietButton } from "../meetings/styles";
import NotFound from "../NotFound";
import type {
  TasksPageQuery,
  TasksPageQuery$data,
} from "./__generated__/TasksPageQuery.graphql";
import { todaySydney, type TaskView } from "./dates";
import ListsDialog from "./ListsDialog";
import { arrange } from "./listing";
import TaskDialog from "./TaskDialog";
import TaskItem from "./TaskItem";
import { useRefresh } from "./useRefresh";

// A task's own fields here are read by `arrange`.
/* eslint-disable relay/unused-fields */
const tasksQuery = graphql`
  query TasksPageQuery(
    $unitId: ID!
    $instanceId: ID!
    $view: TaskView!
    $listId: ID
  ) {
    tallyViewer(instanceId: $instanceId) {
      member {
        id
        name
      }
    }
    tallyLocation(id: $unitId) {
      taskLists {
        id
        name
      }
      sopNotes {
        place
        note {
          id
          title
          content
        }
      }
      tasks(view: $view, listId: $listId) {
        id
        open
        overdue
        showDate
        createdAt
        list {
          id
        }
        ...TaskItem_task
      }
    }
  }
`;
/* eslint-enable relay/unused-fields */

/**
 * A unit's shared to-do list, as in the app's Tasks. What is shown is in the URL (`view`,
 * `list`, and `task` for the one open, or `new`), so it can be linked to and reloaded.
 */
export default function TasksPage() {
  const { unitId = "" } = useParams();
  const { locations } = useViewer();
  const unit = locations.find((l) => l.id === unitId);
  if (!unit) return <NotFound />;
  return <Tasks key={unitId} unit={unit} />;
}

function Tasks({
  unit,
}: {
  unit: { id: string; name: string; instanceId: string };
}) {
  const unitId = unit.id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [message, say] = useMessage();
  const [managing, setManaging] = useState(false);

  const view: TaskView =
    params.get("view") === "scheduled" ? "SCHEDULED" : "DUE";
  const listId = params.get("list") || null;
  const variables = { unitId, instanceId: unit.instanceId, view, listId };
  const { tallyLocation, tallyViewer } =
    useRetryableLazyLoadQuery<TasksPageQuery>(tasksQuery, variables, {
      fetchPolicy: "store-and-network",
    });
  const changed = useRefresh<TasksPageQuery>(tasksQuery, variables);

  const taskId = params.get("task");
  /** The page's address, with only what is changed being different. */
  const showing = (
    next: { view?: TaskView; list?: string | null; task?: string } = {},
  ) => {
    const query = new URLSearchParams();
    if ((next.view ?? view) === "SCHEDULED") query.set("view", "scheduled");
    const list = next.list === undefined ? listId : next.list;
    if (list) query.set("list", list);
    if (next.task) query.set("task", next.task);
    return { search: query.toString() };
  };
  const close = () => void navigate(showing());

  const lists = [...tallyLocation.taskLists].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const list = lists.find((l) => l.id === listId);
  // Deleted, here or by someone else.
  if (listId && !list)
    return (
      <Navigate
        to={showing({ list: null, task: taskId ?? undefined })}
        replace
      />
    );

  const me: Party | null = tallyViewer.member
    ? { kind: "MEMBER", ...tallyViewer.member }
    : null;
  const tasks = arrange(tallyLocation.tasks, view, listId, todaySydney());
  const sop = tallyLocation.sopNotes.find((s) => s.place === "TASKS")?.note;

  return (
    <div className="mx-auto max-w-5xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {unit.name}
        </Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="m-0 font-title text-3xl text-navy">Tasks</h1>
        <Link
          to={showing({ task: "new" })}
          className={`${primaryButton} ml-auto no-underline`}
        >
          New task
        </Link>
      </div>
      <div className="flex flex-col gap-6 md:flex-row md:gap-8">
        <nav aria-label="Lists" className="md:w-52 md:shrink-0">
          <ul className="m-0 flex list-none flex-wrap gap-1 p-0 md:flex-col">
            {[{ id: null, name: "All tasks" }, ...lists].map((l) => (
              <li key={l.id ?? ""} className="max-w-full">
                <Link
                  to={showing({ list: l.id })}
                  aria-current={l.id === listId ? "page" : undefined}
                  className={cn(
                    "block truncate rounded-lg px-3 py-1.5 text-ink no-underline hover:bg-surface-raised",
                    l.id === listId && "bg-surface-sunken font-semibold",
                  )}
                >
                  {l.name}
                </Link>
              </li>
            ))}
            <li>
              <button
                type="button"
                className={quietButton}
                onClick={() => setManaging(true)}
              >
                Manage lists
              </button>
            </li>
          </ul>
        </nav>
        <div className="min-w-0 flex-1">
          {sop && <Sop note={sop} />}
          <nav
            aria-label="View"
            className="mb-3 flex gap-6 border-b border-line"
          >
            {(
              [
                ["DUE", "Due"],
                ["SCHEDULED", "Scheduled"],
              ] as const
            ).map(([value, name]) => (
              <Link
                key={value}
                to={showing({ view: value })}
                aria-current={value === view ? "page" : undefined}
                className={cn(
                  "-mb-px border-b-2 border-transparent px-1 py-2 text-ink-muted no-underline hover:text-ink",
                  value === view && "border-navy font-semibold text-navy",
                )}
              >
                {name}
              </Link>
            ))}
          </nav>
          {tasks.length === 0 ? (
            <Muted className="py-8 text-center">
              {view === "DUE"
                ? "Nothing due. Add a task, or see what’s coming up under Scheduled."
                : "Nothing scheduled. Give a task a future date and it will wait here until then."}
            </Muted>
          ) : (
            <ul className="m-0 list-none p-0">
              {tasks.map((t) => (
                <TaskItem
                  key={t.id}
                  task={t}
                  view={view}
                  showList={!listId}
                  myId={me?.id ?? null}
                  to={showing({ task: t.id })}
                  say={say}
                  onChanged={changed}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
      {taskId && (
        <TaskDialog
          key={taskId}
          taskId={taskId === "new" ? null : taskId}
          unitId={unitId}
          lists={lists}
          listId={listId}
          me={me}
          onDone={(text) => {
            say(text);
            changed();
            close();
          }}
          onClose={close}
        />
      )}
      {managing && (
        <ListsDialog
          unitId={unitId}
          lists={lists}
          onChanged={changed}
          onClose={() => setManaging(false)}
        />
      )}
      <Message text={message} />
    </div>
  );
}

type SopNote = TasksPageQuery$data["tallyLocation"]["sopNotes"][number]["note"];

/** The note the unit has chosen to show with its tasks: its first line, and a way in. */
function Sop({ note }: { note: SopNote }) {
  const [reading, setReading] = useState(false);
  const line = toPlainText(note.content)
    .split("\n")
    .find((l) => l.trim());
  return (
    <>
      <button
        type="button"
        onClick={() => setReading(true)}
        className="mb-4 block w-full cursor-pointer rounded-xl bg-brand/10 px-4 py-3 text-left hover:bg-brand/15"
      >
        <span className="block font-semibold">{note.title}</span>
        {line && (
          <span className="line-clamp-2 text-sm text-ink-muted">{line}</span>
        )}
      </button>
      {reading && (
        <DocumentViewer
          document={{ id: note.id, title: note.title, kind: "NOTE" }}
          onClose={() => setReading(false)}
        />
      )}
    </>
  );
}
