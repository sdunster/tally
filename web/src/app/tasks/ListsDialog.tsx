import { useState, type FormEvent } from "react";
import { graphql, useRelayEnvironment } from "react-relay";

import Dialog from "../../components/ui/Dialog";
import { Muted } from "../../components/ui/Muted";
import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import { field, primaryButton, quietButton } from "../meetings/styles";
import type { ListsDialogCreateMutation } from "./__generated__/ListsDialogCreateMutation.graphql";
import type { ListsDialogDeleteMutation } from "./__generated__/ListsDialogDeleteMutation.graphql";
import type { ListsDialogRenameMutation } from "./__generated__/ListsDialogRenameMutation.graphql";
import DeleteButton from "./DeleteButton";
import { addTaskList, removeTaskList } from "./listing";

export interface List {
  readonly id: string;
  readonly name: string;
}

const MAX_NAME = 100;

/** Add, rename and delete the unit's task lists. */
export default function ListsDialog({
  unitId,
  lists,
  onChanged,
  onClose,
}: {
  unitId: string;
  lists: readonly List[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const environment = useRelayEnvironment();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Resolves to whether it worked. */
  const run = async (change: () => Promise<unknown>) => {
    setProblem(null);
    setBusy(true);
    try {
      await change();
      onChanged();
      return true;
    } catch (error) {
      setProblem(errorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    const added = await run(() =>
      mutate<ListsDialogCreateMutation>(
        environment,
        graphql`
          mutation ListsDialogCreateMutation($unitId: ID!, $name: String!) {
            createTaskList(locationId: $unitId, name: $name) {
              # Read by the page, once it is in the unit's lists.
              # eslint-disable-next-line relay/unused-fields
              id
              # eslint-disable-next-line relay/unused-fields
              name
            }
          }
        `,
        { unitId, name: name.trim() },
        {
          updater: (store) =>
            addTaskList(store, unitId, store.getRootField("createTaskList")),
        },
      ),
    );
    if (added) setName("");
  };

  const rename = (id: string, to: string) =>
    run(() =>
      mutate<ListsDialogRenameMutation>(
        environment,
        graphql`
          mutation ListsDialogRenameMutation($id: ID!, $name: String!) {
            renameTaskList(id: $id, name: $name) {
              # As above.
              # eslint-disable-next-line relay/unused-fields
              name
            }
          }
        `,
        { id, name: to },
      ),
    );

  const remove = (id: string) =>
    run(() =>
      mutate<ListsDialogDeleteMutation>(
        environment,
        graphql`
          mutation ListsDialogDeleteMutation($id: ID!) {
            deleteTaskList(id: $id)
          }
        `,
        { id },
        { updater: (store) => removeTaskList(store, unitId, id) },
      ),
    );

  return (
    <Dialog title="Task lists" onClose={onClose}>
      <Muted className="mt-0 mb-4">
        Lists group the unit’s tasks, for example by vehicle or area. Every task
        also shows under All tasks.
      </Muted>
      <form onSubmit={add} className="mb-4 flex gap-2">
        <input
          className={field}
          aria-label="New list name"
          placeholder="New list, e.g. Vehicles"
          value={name}
          maxLength={MAX_NAME}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          disabled={!name.trim() || busy}
          className={primaryButton}
        >
          Add
        </button>
      </form>
      {problem && (
        <p role="alert" className="text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
      {lists.length === 0 && <Muted>No lists yet.</Muted>}
      <ul className="m-0 list-none p-0">
        {lists.map((l) => (
          <ListRow
            key={l.id}
            list={l}
            busy={busy}
            onRename={(to) => rename(l.id, to)}
            onDelete={() => remove(l.id)}
          />
        ))}
      </ul>
    </Dialog>
  );
}

function ListRow({
  list,
  busy,
  onRename,
  onDelete,
}: {
  list: List;
  busy: boolean;
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => Promise<unknown>;
}) {
  // Null when it isn't being renamed.
  const [name, setName] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const to = name?.trim();
    if (!to || to === list.name) return setName(null);
    if (await onRename(to)) setName(null);
  };

  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-line-faint py-2 last:border-b-0">
      {name === null ? (
        <>
          <span className="min-w-0 flex-1 wrap-break-word">{list.name}</span>
          <button
            type="button"
            aria-label={`Rename ${list.name}`}
            className={quietButton}
            onClick={() => setName(list.name)}
          >
            Rename
          </button>
          <DeleteButton
            name={list.name}
            question="Its tasks stay, under All tasks."
            disabled={busy}
            onDelete={onDelete}
          />
        </>
      ) : (
        <form onSubmit={save} className="flex flex-1 gap-2">
          <input
            autoFocus
            className={field}
            aria-label={`New name for ${list.name}`}
            value={name}
            maxLength={MAX_NAME}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" disabled={busy} className={primaryButton}>
            Save
          </button>
          <button
            type="button"
            className={quietButton}
            onClick={() => setName(null)}
          >
            Cancel
          </button>
        </form>
      )}
    </li>
  );
}
