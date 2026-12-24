import { useState, type FormEvent } from "react";

import Dialog from "../components/ui/Dialog";
import { Muted } from "../components/ui/Muted";
import { errorText } from "../lib/relayErrors";
import { field, primaryButton, quietButton } from "./meetings/styles";
import DeleteButton from "./tasks/DeleteButton";

export interface Named {
  readonly id: string;
  readonly name: string;
}

const MAX_NAME = 100;

/** Add, rename and delete what a unit groups its things by: task lists, map layers. */
export default function NamesDialog({
  title,
  noun,
  hint,
  placeholder,
  question,
  items,
  onAdd,
  onRename,
  onDelete,
  onChanged,
  onClose,
}: {
  title: string;
  /** One of them, such as "list". */
  noun: string;
  hint: string;
  placeholder: string;
  /** What deleting one does. */
  question: string;
  items: readonly Named[];
  onAdd: (name: string) => Promise<unknown>;
  onRename: (id: string, name: string) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  onChanged: () => void;
  onClose: () => void;
}) {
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
    if (await run(() => onAdd(name.trim()))) setName("");
  };

  return (
    <Dialog title={title} onClose={onClose}>
      <Muted className="mt-0 mb-4">{hint}</Muted>
      <form onSubmit={add} className="mb-4 flex gap-2">
        <input
          className={field}
          aria-label={`New ${noun} name`}
          placeholder={placeholder}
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
      {items.length === 0 && <Muted>No {noun}s yet.</Muted>}
      <ul className="m-0 list-none p-0">
        {items.map((item) => (
          <Row
            key={item.id}
            item={item}
            question={question}
            busy={busy}
            onRename={(to) => run(() => onRename(item.id, to))}
            onDelete={() => run(() => onDelete(item.id))}
          />
        ))}
      </ul>
    </Dialog>
  );
}

function Row({
  item,
  question,
  busy,
  onRename,
  onDelete,
}: {
  item: Named;
  question: string;
  busy: boolean;
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => Promise<unknown>;
}) {
  // Null when it isn't being renamed.
  const [name, setName] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const to = name?.trim();
    if (!to || to === item.name) return setName(null);
    if (await onRename(to)) setName(null);
  };

  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-line-faint py-2 last:border-b-0">
      {name === null ? (
        <>
          <span className="min-w-0 flex-1 wrap-break-word">{item.name}</span>
          <button
            type="button"
            aria-label={`Rename ${item.name}`}
            className={quietButton}
            onClick={() => setName(item.name)}
          >
            Rename
          </button>
          <DeleteButton
            name={item.name}
            question={question}
            disabled={busy}
            onDelete={onDelete}
          />
        </>
      ) : (
        <form onSubmit={save} className="flex flex-1 gap-2">
          <input
            autoFocus
            className={field}
            aria-label={`New name for ${item.name}`}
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
