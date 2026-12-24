import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { useRelayEnvironment } from "react-relay";
import { useNavigate } from "react-router";

import { errorText } from "../../lib/relayErrors";
import Problem from "../documents/Problem";
import {
  field,
  label,
  outlineButton,
  primaryButton,
  quietButton,
} from "../meetings/styles";
import {
  createChecklist,
  sameFields,
  saveChecklist,
  type Fields,
  type Saved,
} from "./checklistActions";
import { drafts } from "./drafts";
import {
  addItems,
  draftItems,
  itemTexts,
  MAX_DESCRIPTION,
  MAX_ITEM,
  MAX_ITEMS,
  MAX_NAME,
  moveItem,
} from "./items";

const EMPTY: Fields = { name: "", description: "", items: [] };

/**
 * Adds or edits a checklist: its name, description and the items to check, in order. An
 * edit left without saving is still there on coming back (see drafts.ts).
 */
export default function Editor({
  unitId,
  checklist,
}: {
  unitId: string;
  /** What is being edited; null for a new checklist. */
  checklist: { id: string; saved: Saved } | null;
}) {
  const environment = useRelayEnvironment();
  const navigate = useNavigate();
  const initial = checklist?.saved ?? EMPTY;
  const draftKey = checklist?.id ?? `new ${unitId}`;
  const [draft] = useState(() => drafts.get(draftKey));
  const [restored, setRestored] = useState(!!draft);
  // What the API had when this edit was begun, or when it last clashed.
  const [base, setBase] = useState(
    draft ? draft.base : (checklist?.saved ?? null),
  );
  const [name, setName] = useState((draft ?? initial).name);
  const [description, setDescription] = useState(
    (draft ?? initial).description,
  );
  const [items, setItems] = useState(
    () => draft?.items ?? draftItems(initial.items),
  );
  // What is being typed into the field that adds an item.
  const [adding, setAdding] = useState(draft?.adding ?? "");
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const addField = useRef<HTMLInputElement>(null);

  // Something typed but not yet added still counts, so that saving doesn't lose it.
  const fields: Fields = {
    name: name.trim(),
    description: description.trim(),
    items: itemTexts(addItems(items, adding)),
  };
  const dirty = !sameFields(base ?? EMPTY, fields);
  const canSave = !!fields.name && fields.items.length > 0 && !saving;
  const full = items.length >= MAX_ITEMS;

  useEffect(() => {
    if (dirty) drafts.set(draftKey, { name, description, items, adding, base });
    else drafts.delete(draftKey);
  }, [dirty, draftKey, name, description, items, adding, base]);

  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const start = (from: Fields) => {
    setName(from.name);
    setDescription(from.description);
    setItems(draftItems(from.items));
    setAdding("");
    setRestored(false);
    setConflict(false);
    setProblem(null);
  };

  const leave = (to: string) => {
    drafts.delete(draftKey);
    void navigate(to, { replace: true });
  };
  const home = `/app/u/${unitId}/checklists`;

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSave) return;
    setProblem(null);
    setConflict(false);
    setSaving(true);
    try {
      if (!checklist || !base) {
        leave(`${home}/${await createChecklist(environment, unitId, fields)}`);
        return;
      }
      const result = await saveChecklist(
        environment,
        checklist.id,
        base.version,
        fields,
      );
      if (result.type === "saved") {
        leave(`${home}/${checklist.id}`);
        return;
      }
      setBase(result.latest);
      setConflict(true);
    } catch (error) {
      setProblem(`This hasn't been saved. ${errorText(error)}`);
    }
    setSaving(false);
  };

  const add = (text: string) => {
    setItems((all) => addItems(all, text));
    setAdding("");
  };
  // A text field drops line breaks, so a pasted list is taken before it gets there.
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (!/[\r\n]/.test(text.trim())) return;
    e.preventDefault();
    const { selectionStart, selectionEnd, value } = e.currentTarget;
    add(
      value.slice(0, selectionStart ?? value.length) +
        text +
        value.slice(selectionEnd ?? value.length),
    );
  };
  const addOnEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    add(adding);
  };

  /** The nth item's control of a kind, to keep the keyboard where it was. */
  const control = (index: number, kind: "text" | "up" | "down" | "remove") =>
    list.current?.children[index]?.querySelector<HTMLElement>(
      `[data-control="${kind}"]`,
    );
  const nextOnEnter = (e: KeyboardEvent, index: number) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    (control(index + 1, "text") ?? addField.current)?.focus();
  };
  const move = (index: number, by: -1 | 1) => {
    flushSync(() => setItems((all) => moveItem(all, index, by)));
    const to = index + by;
    // At either end, the way on is off, so go to the way back.
    const atEnd = to === 0 || to === items.length - 1;
    const onward = by < 0 ? "up" : "down";
    const back = by < 0 ? "down" : "up";
    control(to, atEnd ? back : onward)?.focus();
  };
  const remove = (index: number) => {
    flushSync(() => setItems((all) => all.toSpliced(index, 1)));
    (
      control(Math.min(index, items.length - 2), "remove") ?? addField.current
    )?.focus();
  };

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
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
              setBase(checklist?.saved ?? null);
              start(initial);
            }}
          >
            Discard them
          </button>
        </div>
      )}
      <label className={label}>
        Name
        <input
          autoFocus={!checklist}
          className={`${field} text-lg font-semibold`}
          placeholder="e.g. Vehicle pre-start"
          value={name}
          maxLength={MAX_NAME}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className={label}>
        When to use it (optional)
        <textarea
          rows={2}
          className={`${field} field-sizing-content text-base`}
          value={description}
          maxLength={MAX_DESCRIPTION}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>

      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1 p-0 text-sm text-ink-muted">Items</legend>
        <ol ref={list} className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((item, index) => {
            const what = item.text.trim() || `item ${index + 1}`;
            return (
              <li key={item.key} className="flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className="w-7 shrink-0 pr-1 text-right text-sm text-ink-muted tabular-nums"
                >
                  {index + 1}
                </span>
                <input
                  data-control="text"
                  aria-label={`Item ${index + 1}`}
                  className={`${field} min-w-0 flex-1`}
                  value={item.text}
                  maxLength={MAX_ITEM}
                  onKeyDown={(e) => nextOnEnter(e, index)}
                  onChange={(e) => {
                    const text = e.target.value;
                    setItems((all) =>
                      all.map((i) => (i.key === item.key ? { ...i, text } : i)),
                    );
                  }}
                />
                <button
                  type="button"
                  data-control="up"
                  aria-label={`Move ${what} up`}
                  disabled={index === 0}
                  className={iconButton}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  data-control="down"
                  aria-label={`Move ${what} down`}
                  disabled={index === items.length - 1}
                  className={iconButton}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  data-control="remove"
                  aria-label={`Remove ${what}`}
                  className={iconButton}
                  onClick={() => remove(index)}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ol>
        {!full && (
          <div className="mt-2 flex items-center gap-2 pl-8">
            <input
              ref={addField}
              aria-label="New item"
              placeholder={
                items.length === 0
                  ? "First item, e.g. Tyres inflated"
                  : "Add an item"
              }
              className={`${field} min-w-0 flex-1`}
              value={adding}
              maxLength={MAX_ITEM}
              onKeyDown={addOnEnter}
              onPaste={paste}
              onChange={(e) => setAdding(e.target.value)}
            />
            <button
              type="button"
              disabled={!adding.trim()}
              className={outlineButton}
              onClick={() => {
                add(adding);
                addField.current?.focus();
              }}
            >
              Add
            </button>
          </div>
        )}
        <p className="mt-2 mb-0 pl-8 text-sm text-ink-muted">
          {full
            ? `A checklist can have at most ${MAX_ITEMS} items.`
            : "One thing to check per item, in the order to check them. Paste a list to add every line at once."}
        </p>
      </fieldset>

      <Problem text={problem} />
      {conflict && base && checklist ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg bg-brand/10 px-4 py-2"
        >
          <span className="flex-1">
            Someone else changed this checklist while you were editing it.{" "}
            <a
              href={`${home}/${checklist.id}`}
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
            disabled={!canSave}
            onClick={() => void save()}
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
              leave(checklist ? `${home}/${checklist.id}` : home);
            }}
          >
            Cancel
          </button>
          <button type="submit" disabled={!canSave} className={primaryButton}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </form>
  );
}

const iconButton = `${quietButton} shrink-0 px-2`;
