import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { errorText } from "../../lib/relayErrors";
import {
  field,
  label,
  outlineButton,
  primaryButton,
  quietButton,
} from "../meetings/styles";
import { sameFields, type Fields, type Saved } from "./actions";
import { drafts } from "./drafts";
import { MAX_TITLE } from "./files";
import Problem from "./Problem";
import TextEditor from "./TextEditor";
import { useDocumentActions } from "./useDocumentActions";

/**
 * Writes a new note, or edits a note or a PDF's title, description and folder. An edit
 * left without saving is still there on coming back (see drafts.ts).
 */
export default function Editor({
  unitId,
  document,
  isPdf = false,
  folders,
  initial,
}: {
  unitId: string;
  /** What is being edited; null for a new note. */
  document: { id: string; saved: Saved } | null;
  isPdf?: boolean;
  folders: readonly { readonly id: string; readonly name: string }[];
  /** What a new note starts with. */
  initial: Fields;
}) {
  const navigate = useNavigate();
  const actions = useDocumentActions(unitId);
  const draftKey = document?.id ?? `new ${unitId}`;
  const [draft] = useState(() => drafts.get(draftKey));
  const [restored, setRestored] = useState(!!draft);
  // What the API had when this edit was begun, or when it last clashed.
  const [base, setBase] = useState(
    draft ? draft.base : (document?.saved ?? null),
  );
  const [title, setTitle] = useState((draft ?? initial).title);
  const [content, setContent] = useState((draft ?? initial).content);
  const [folderId, setFolderId] = useState((draft ?? initial).folderId);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const dirty = base
    ? !sameFields(base, { title, content, folderId })
    : !!(title || content);

  useEffect(() => {
    if (dirty) drafts.set(draftKey, { title, content, folderId, base });
    else drafts.delete(draftKey);
  }, [dirty, draftKey, title, content, folderId, base]);

  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const start = (from: Fields) => {
    setTitle(from.title);
    setContent(from.content);
    setFolderId(from.folderId);
    setRestored(false);
    setConflict(false);
    setProblem(null);
  };

  const leave = (to: string) => {
    drafts.delete(draftKey);
    void navigate(to, { replace: true });
  };
  const list = `/app/u/${unitId}/documents`;

  const save = (e?: FormEvent) => {
    e?.preventDefault();
    if (!title.trim() || saving) return;
    const fields = { title: title.trim(), content, folderId };
    setProblem(null);
    setConflict(false);
    setSaving(true);
    const failed = (error: unknown) => {
      setProblem(`This hasn't been saved. ${errorText(error)}`);
      setSaving(false);
    };
    if (!document || !base) {
      actions
        .createNote(fields)
        .then((id) => leave(`${list}/${id}`))
        .catch(failed);
      return;
    }
    actions
      .save(document.id, base, fields)
      .then((result) => {
        if (result.type === "saved") return leave(`${list}/${document.id}`);
        setBase(result.latest);
        setConflict(true);
        setSaving(false);
      })
      .catch(failed);
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {restored && !conflict && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-lg bg-brand/10 px-4 py-2"
        >
          <span className="flex-1">
            These are the changes you hadn't saved when you left.
          </span>
          <button
            type="button"
            className={outlineButton}
            onClick={() => {
              setBase(document?.saved ?? null);
              start(initial);
            }}
          >
            Discard them
          </button>
        </div>
      )}
      <label className={label}>
        Title
        <input
          autoFocus={!document}
          className={`${field} text-lg font-semibold`}
          value={title}
          maxLength={MAX_TITLE}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <TextEditor
        label={isPdf ? "Description" : "Note"}
        placeholder={
          isPdf ? "Add a description (optional)…" : "Write your note…"
        }
        text={content}
        onText={setContent}
      />
      <label className={label}>
        Folder
        <select
          className={field}
          value={folderId ?? ""}
          onChange={(e) => setFolderId(e.target.value || null)}
        >
          <option value="">None</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>

      <Problem text={problem} />
      {conflict && base && document ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg bg-brand/10 px-4 py-2"
        >
          <span className="flex-1">
            Someone else changed this while you were writing.{" "}
            <a
              href={`${list}/${document.id}`}
              target="_blank"
              rel="noreferrer"
              className="text-navy underline"
            >
              See theirs
            </a>
          </span>
          <button
            type="button"
            className={outlineButton}
            onClick={() => save()}
          >
            Keep mine
          </button>
          <button
            type="button"
            className={outlineButton}
            onClick={() => start(base)}
          >
            Use theirs
          </button>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className={quietButton}
            onClick={() => {
              if (dirty && !window.confirm("Discard your changes?")) return;
              leave(document ? `${list}/${document.id}` : list);
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!title.trim() || saving}
            className={primaryButton}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </form>
  );
}
