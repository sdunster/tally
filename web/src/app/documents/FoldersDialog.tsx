import { useState, type FormEvent } from "react";

import Dialog from "../../components/ui/Dialog";
import { Muted } from "../../components/ui/Muted";
import { errorText } from "../../lib/relayErrors";
import { field, outlineButton, primaryButton } from "../meetings/styles";
import type { DocumentActions } from "./actions";
import Problem from "./Problem";

interface Folder {
  readonly id: string;
  readonly name: string;
}

const MAX_NAME = 100;

/** Add, rename and delete a unit's document folders. */
export default function FoldersDialog({
  folders,
  actions,
  onClose,
}: {
  folders: readonly Folder[];
  actions: DocumentActions;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /** Whether it was done. */
  const run = (change: Promise<void>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    return change
      .then(
        () => true,
        (error: unknown) => {
          setProblem(errorText(error));
          return false;
        },
      )
      .finally(() => setBusy(false));
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    void run(actions.createFolder(name.trim())).then(
      (done) => done && setName(""),
    );
  };

  return (
    <Dialog title="Folders" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <form onSubmit={add} className="flex gap-2">
          <input
            aria-label="New folder name"
            placeholder="New folder, e.g. Vehicles"
            className={field}
            value={name}
            maxLength={MAX_NAME}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className={primaryButton}
          >
            Add
          </button>
        </form>
        <Problem text={problem} />
        {folders.length === 0 && <Muted className="m-0">No folders yet.</Muted>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {folders.map((f) => (
            <FolderRow
              // Starts again from the name it has once renamed.
              key={`${f.id} ${f.name}`}
              folder={f}
              busy={busy}
              onRename={(to) => run(actions.renameFolder(f.id, to))}
              onDelete={() => run(actions.deleteFolder(f.id))}
            />
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

function FolderRow({
  folder,
  busy,
  onRename,
  onDelete,
}: {
  folder: Folder;
  busy: boolean;
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
}) {
  const [name, setName] = useState(folder.name);
  const [deleting, setDeleting] = useState(false);
  const changed = name.trim() !== "" && name.trim() !== folder.name;

  if (deleting)
    return (
      <li className="flex flex-wrap items-center gap-2 rounded-lg bg-brand/10 px-3 py-2">
        <span className="min-w-0 flex-1">
          Delete “{folder.name}”? What's in it isn't deleted: it stays under All
          documents.
        </span>
        <button
          type="button"
          disabled={busy}
          className={outlineButton}
          onClick={() => void onDelete()}
        >
          Delete folder
        </button>
        <button
          type="button"
          className={outlineButton}
          onClick={() => setDeleting(false)}
        >
          Keep
        </button>
      </li>
    );
  return (
    <li>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) void onRename(name.trim());
        }}
      >
        <input
          aria-label={`Name of ${folder.name}`}
          className={field}
          value={name}
          maxLength={MAX_NAME}
          onChange={(e) => setName(e.target.value)}
        />
        {changed ? (
          <button type="submit" disabled={busy} className={outlineButton}>
            Rename
          </button>
        ) : (
          <button
            type="button"
            aria-label={`Delete ${folder.name}`}
            className={outlineButton}
            onClick={() => setDeleting(true)}
          >
            Delete
          </button>
        )}
      </form>
    </li>
  );
}
