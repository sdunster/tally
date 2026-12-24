import { useState, type FormEvent, type ReactNode } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";

import { mutate } from "../../lib/mutate";
import { cn } from "../../lib/tw";
import {
  hasParty,
  partyInput,
  partyKey,
  toggleParty,
  type Party,
} from "../meetings/parties";
import { UnitPartyPicker } from "../meetings/PartyPicker";
import { errorText, isConflict } from "../../lib/relayErrors";
import { field, label, outlineButton, primaryButton } from "../meetings/styles";
import type { TaskEditor_task$key } from "./__generated__/TaskEditor_task.graphql";
import type { TaskEditorCreateMutation } from "./__generated__/TaskEditorCreateMutation.graphql";
import type { TaskEditorUpdateMutation } from "./__generated__/TaskEditorUpdateMutation.graphql";
import { MAX_ASSIGNEES, sameParties } from "./assignees";
import {
  changedIds,
  linkItems,
  type LinkItem,
  type PhotoItem,
} from "./attachments";
import { dayInText, todaySydney } from "./dates";
import { listTask } from "./listing";
import type { List } from "./ListsDialog";
import TaskLinks from "./TaskLinks";
import TaskPhotos from "./TaskPhotos";

const NO_IDS: readonly string[] = [];

/** The form for a new task (no `task`), or to change an open one. */
export default function TaskEditor({
  task: taskKey,
  draft,
  unitId,
  lists,
  listId: initialListId,
  me,
  onDone,
  onReload,
}: {
  task: TaskEditor_task$key | null;
  /** What a new task starts out as. */
  draft?: { readonly title: string; readonly description: string };
  unitId: string;
  lists: readonly List[];
  /** The list a new task goes on. */
  listId: string | null;
  me: Party | null;
  onDone: (message: string) => void;
  /** Read the task again and start over from that. */
  onReload?: () => void;
}) {
  const latest = useFragment(
    // Some are read by linkItems, sameParties and TaskPhotos.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment TaskEditor_task on Task {
        id
        version
        title
        description
        dueDate
        list {
          id
        }
        recurrence {
          every
          unit
        }
        assigneeIds
        assigneeParties {
          kind
          id
          name
        }
        photoAssetIds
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
  // As it was when the form was filled in. The list behind this is read again meanwhile,
  // and saving over a version that was never shown here would undo someone's change.
  const [task] = useState(latest);
  const environment = useRelayEnvironment();

  const [title, setTitle] = useState(task?.title ?? draft?.title ?? "");
  const [description, setDescription] = useState(
    task?.description ?? draft?.description ?? "",
  );
  const [listId, setListId] = useState(
    task ? (task.list?.id ?? null) : initialListId,
  );
  const [dueDate, setDueDate] = useState(task?.dueDate ?? "");
  const [repeats, setRepeats] = useState(!!task?.recurrence);
  const [every, setEvery] = useState(String(task?.recurrence?.every ?? 1));
  const [unit, setUnit] = useState<"DAYS" | "WEEKS">(
    task?.recurrence?.unit === "DAYS" ? "DAYS" : "WEEKS",
  );
  const [assignees, setAssignees] = useState<readonly Party[]>(
    task?.assigneeParties ?? [],
  );
  const [assigning, setAssigning] = useState(false);
  const [photos, setPhotos] = useState<readonly PhotoItem[]>(
    () => task?.photos.map((p) => ({ ...p, key: p.id })) ?? [],
  );
  const [links, setLinks] = useState<readonly LinkItem[]>(() =>
    task ? linkItems(task) : [],
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  // Unchanged, they are left out, so that a member deleted since stays on it.
  const sameAssignees = !!task && sameParties(assignees, task.assigneeParties);
  const uploading = photos.some((p) => !p.id && !p.error);
  const waiting = uploading
    ? "Photos are still uploading."
    : photos.some((p) => p.error)
      ? "Some photos didn’t upload. Try them again or remove them."
      : null;

  const toggleAssignee = (p: Party) =>
    setAssignees((now) =>
      hasParty(now, p) || now.length < MAX_ASSIGNEES
        ? toggleParty(now, p)
        : now,
    );

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || waiting) return;
    if (!title.trim()) return setProblem("Say what needs doing.");
    setBusy(true);
    setProblem(null);
    setConflict(false);
    const idsOf = (name: LinkItem["field"]) =>
      links.filter((l) => l.field === name).map((l) => l.id);
    const input = {
      title: title.trim(),
      // Always given: null clears each of these.
      description: description.trim() || null,
      listId: lists.some((l) => l.id === listId) ? listId : null,
      dueDate: dueDate || null,
      recurrence: repeats ? { every: Number(every), unit } : null,
      // Left out where nothing was changed.
      assigneeParties: sameAssignees ? undefined : assignees.map(partyInput),
      photoAssetIds: changedIds(
        photos.flatMap((p) => p.id ?? []),
        // Photos that can't be read are left out of `photos`, and so of the form.
        task?.photos.map((p) => p.id) ?? NO_IDS,
      ),
      noteIds: changedIds(idsOf("noteIds"), task?.noteIds ?? NO_IDS),
      documentIds: changedIds(
        idsOf("documentIds"),
        task?.documentIds ?? NO_IDS,
      ),
    };
    try {
      if (task) {
        await mutate<TaskEditorUpdateMutation>(
          environment,
          graphql`
            mutation TaskEditorUpdateMutation(
              $id: ID!
              $expectedVersion: Int!
              $title: String
              $description: String
              $listId: ID
              $dueDate: String
              $recurrence: TaskRecurrenceInput
              $assigneeParties: [PartyInput!]
              $photoAssetIds: [ID!]
              $noteIds: [ID!]
              $documentIds: [ID!]
            ) {
              updateTask(
                id: $id
                expectedVersion: $expectedVersion
                title: $title
                description: $description
                listId: $listId
                dueDate: $dueDate
                recurrence: $recurrence
                assigneeParties: $assigneeParties
                photoAssetIds: $photoAssetIds
                noteIds: $noteIds
                documentIds: $documentIds
              ) {
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...TaskItem_task
              }
            }
          `,
          { id: task.id, expectedVersion: task.version, ...input },
          {
            updater: (store) =>
              listTask(store, unitId, store.getRootField("updateTask")),
          },
        );
        onDone("Task saved.");
      } else {
        const { createTask } = await mutate<TaskEditorCreateMutation>(
          environment,
          graphql`
            mutation TaskEditorCreateMutation(
              $unitId: ID!
              $title: String!
              $description: String
              $listId: ID
              $dueDate: String
              $recurrence: TaskRecurrenceInput
              $assigneeParties: [PartyInput!]
              $photoAssetIds: [ID!]
              $noteIds: [ID!]
              $documentIds: [ID!]
            ) {
              createTask(
                locationId: $unitId
                title: $title
                description: $description
                listId: $listId
                dueDate: $dueDate
                recurrence: $recurrence
                assigneeParties: $assigneeParties
                photoAssetIds: $photoAssetIds
                noteIds: $noteIds
                documentIds: $documentIds
              ) {
                showDate
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...TaskItem_task
              }
            }
          `,
          { unitId, ...input },
          {
            updater: (store) =>
              listTask(store, unitId, store.getRootField("createTask")),
          },
        );
        onDone(
          createTask.showDate > todaySydney()
            ? `Task added. It’s under Scheduled until ${dayInText(createTask.showDate)}.`
            : "Task added.",
        );
      }
    } catch (error) {
      setConflict(isConflict(error));
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  const number = Number(every);
  const span =
    unit === "DAYS"
      ? number === 1
        ? "a day"
        : `${number} days`
      : number === 1
        ? "a week"
        : `${number} weeks`;

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <label className={label}>
        Task
        <input
          required
          className={`${field} text-lg`}
          placeholder="What needs doing?"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className={label}>
        Details
        <textarea
          rows={3}
          className={field}
          value={description}
          maxLength={5000}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>

      <div>
        <label className={label}>
          Start on
          <input
            type="date"
            className={cn(field, "w-auto self-start")}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </label>
        <Hint>
          {dueDate > todaySydney()
            ? "The task stays under Scheduled until this day, then shows for everyone."
            : dueDate
              ? "It shows for everyone straight away."
              : repeats
                ? "No date: it’s due today."
                : "No date: it shows for everyone straight away."}
        </Hint>
      </div>

      <div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={repeats}
              onChange={(e) => setRepeats(e.target.checked)}
            />
            Repeats
          </label>
          {repeats && (
            <>
              <span>every</span>
              <input
                type="number"
                required
                min={1}
                max={365}
                step={1}
                aria-label="Repeat every"
                className={cn(field, "w-20")}
                value={every}
                onChange={(e) => setEvery(e.target.value)}
              />
              <select
                aria-label="Days or weeks"
                className={cn(field, "w-auto")}
                value={unit}
                onChange={(e) =>
                  setUnit(e.target.value === "DAYS" ? "DAYS" : "WEEKS")
                }
              >
                <option value="DAYS">{number === 1 ? "day" : "days"}</option>
                <option value="WEEKS">{number === 1 ? "week" : "weeks"}</option>
              </select>
            </>
          )}
        </div>
        <Hint>
          {!repeats
            ? "Once completed, it’s done."
            : number >= 1
              ? `When someone completes it, it comes back ${span} later.${unit === "WEEKS" ? " It isn’t overdue until it has shown for a full week." : ""}`
              : null}
        </Hint>
      </div>

      <Section title="Assigned to">
        {assignees.length > 0 && (
          <ul className="m-0 mb-2 flex list-none flex-wrap gap-2 p-0">
            {assignees.map((p) => (
              <li
                key={partyKey(p)}
                className="flex max-w-full items-center rounded-full bg-surface-sunken pl-3"
              >
                <span className="truncate">{p.name}</span>
                <button
                  type="button"
                  aria-label={`Unassign ${p.name}`}
                  onClick={() => toggleAssignee(p)}
                  className="size-8 shrink-0 cursor-pointer rounded-full text-lg/none text-ink-muted hover:text-ink"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-expanded={assigning}
            className={outlineButton}
            onClick={() => setAssigning((a) => !a)}
          >
            {assigning ? "Done" : "Assign someone"}
          </button>
          {me && !hasParty(assignees, me) && (
            <button
              type="button"
              disabled={assignees.length >= MAX_ASSIGNEES}
              className={outlineButton}
              onClick={() => toggleAssignee(me)}
            >
              Assign to me
            </button>
          )}
        </div>
        {assigning && (
          <div
            className="mt-3"
            onKeyDown={(e) => {
              // Enter in its search picks someone, and mustn't also save the task.
              if (e.key === "Enter" && e.target instanceof HTMLInputElement)
                e.preventDefault();
            }}
          >
            <UnitPartyPicker
              unitId={unitId}
              selected={assignees}
              onPick={toggleAssignee}
            />
          </div>
        )}
        <Hint>
          {assignees.length >= MAX_ASSIGNEES
            ? `A task can be assigned to at most ${MAX_ASSIGNEES}.`
            : assignees.length > 0
              ? "Anyone at the unit can still see and complete it. Members you add are told it’s theirs."
              : sameAssignees && task.assigneeIds.length > 0
                ? "The members it was assigned to have since been deleted."
                : "Unassigned, it’s for anyone at the unit."}
        </Hint>
      </Section>

      {lists.length > 0 && (
        <label className={label}>
          List
          <select
            className={field}
            value={listId ?? ""}
            onChange={(e) => setListId(e.target.value || null)}
          >
            <option value="">None</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <Section title="Photos">
        <TaskPhotos unitId={unitId} photos={photos} onChange={setPhotos} />
      </Section>

      <Section title="Notes and documents">
        <TaskLinks unitId={unitId} links={links} onChange={setLinks} />
      </Section>

      <div className="flex flex-wrap items-center justify-end gap-4">
        {(problem ?? waiting) && (
          <p
            role={problem ? "alert" : "status"}
            className="m-0 basis-full text-red-700 dark:text-red-400"
          >
            {problem ?? waiting}
          </p>
        )}
        {conflict && onReload && (
          <button type="button" className={outlineButton} onClick={onReload}>
            Discard mine and show the latest
          </button>
        )}
        <button
          type="submit"
          disabled={busy || !!waiting}
          className={primaryButton}
        >
          {busy ? "Saving…" : task ? "Save" : "Add task"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="m-0 mb-1 text-sm font-normal text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="mt-1.5 mb-0 text-sm text-ink-muted">{children}</p>;
}
