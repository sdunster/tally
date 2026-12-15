import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import { Popover } from "../../../components/ui/Dialog";
import { continueList } from "../../../lib/markdown";
import { cn } from "../../../lib/tw";
import Markdown from "../Markdown";
import type { Party } from "../parties";
import { NOBODY, partyKey } from "../parties";
import PartyPicker from "../PartyPicker";
import AttachDialog from "./AttachDialog";
import { attachmentKey, type Attachment, type Kind } from "./attachments";
import {
  commandFor,
  findTrigger,
  matchCommands,
  matchPeople,
  withoutTrigger,
  type Command,
} from "./commands";
import { useDoc, type Place } from "./DocContext";
import KindIcon from "./KindIcon";

/**
 * A bullet's text with whose it is after it (under it, when it has more than one line),
 * then its pills. While it is being written
 * in (`active`) there is a + under it, the text takes the shortcuts in commands.ts, and
 * one that is nobody's says so, to be changed.
 */
export default function BulletBody({
  place,
  text,
  onText,
  alwaysOpen = false,
  untitled,
  owner,
  onOwner,
  attachments,
  onAttach,
  onFiles,
  onEnter,
  onEmptyBackspace,
  onShift,
  pills,
  tools,
}: {
  place: Place;
  text: string;
  onText: (text: string) => void;
  /** Show the field even while it isn't being written in. */
  alwaysOpen?: boolean;
  /** Shown for a bullet with no text. */
  untitled: string;
  /** Null for nobody. */
  owner: Party | null;
  onOwner: (owner: Party | null) => Promise<boolean>;
  attachments: readonly Attachment[];
  onAttach: (added: Attachment[]) => void;
  onFiles: (files: File[]) => void;
  onEnter: () => void;
  onEmptyBackspace: () => void;
  onShift?: (by: 1 | -1) => void;
  pills?: ReactNode;
  /** Beside the +. */
  tools?: ReactNode;
}) {
  const { active: activePlace, activate } = useDoc();
  const active = activePlace === place;
  const [open, setOpen] = useState<
    { type: "attach"; kind: Kind | null } | { type: "owner" } | null
  >(null);
  const id = useId();
  const ownerAnchor = `--owner-${id}`;
  const attachAnchor = `--attach-${id}`;
  const area = useRef<HTMLTextAreaElement>(null);
  /** Where in the text a click to write in it landed. */
  const clicked = useRef<number | null>(null);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    if (!active) return el.blur();
    if (document.activeElement === el) return;
    el.focus();
    const at = clicked.current ?? el.value.length;
    clicked.current = null;
    el.setSelectionRange(at, at);
  }, [active]);

  const close = () => {
    setOpen(null);
    // Once the dialog has gone, back to the text.
    requestAnimationFrame(() => area.current?.focus());
  };

  // Lines as written: one long enough to wrap is still one.
  const multiline = text.trim().includes("\n");
  const pickOwner = (p: Party) => onOwner(p === NOBODY ? null : p);
  const ownerButton = (active || owner) && (
    <span
      style={{ anchorName: ownerAnchor }}
      className={cn(
        "whitespace-nowrap text-ink-muted",
        alwaysOpen && !active && "hidden",
      )}
    >
      {multiline ? "— " : "\u00a0— "}
      <button
        type="button"
        title="Change whose item this is"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          setOpen({ type: "owner" });
        }}
        className="-mx-1 cursor-pointer rounded px-1 hover:bg-surface-sunken hover:text-ink"
      >
        {owner?.name ?? "nobody"}
      </button>
    </span>
  );

  return (
    <div className="min-w-0 flex-1">
      {active || alwaysOpen ? (
        <div
          className={multiline ? "flex flex-col items-start" : "flex items-end"}
        >
          <Field
            area={area}
            text={text}
            onText={onText}
            active={active}
            placeholder={
              alwaysOpen
                ? "Add an item. Type / to attach things, @ for whose it is."
                : untitled
            }
            onFocus={() => activate(place)}
            onDone={() => activate(null)}
            onCommand={({ action }) =>
              setOpen(
                action.type === "owner"
                  ? { type: "owner" }
                  : { type: "attach", kind: action.kind },
              )
            }
            onPerson={(p) => void pickOwner(p)}
            place={place}
            onEnter={onEnter}
            onEmptyBackspace={onEmptyBackspace}
            onShift={onShift}
          />
          {ownerButton}
        </div>
      ) : (
        <div
          tabIndex={0}
          // A click in the text writes there; links in it still work.
          onClick={(e) => {
            if ((e.target as Element).closest("a")) return;
            if (window.getSelection()?.toString()) return;
            clicked.current = sourceOffset(e, text);
            activate(place);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.target !== e.currentTarget) return;
            e.preventDefault();
            activate(place);
          }}
          className="cursor-text rounded"
        >
          {text.trim() ? (
            <>
              <Markdown text={text} end={multiline ? null : ownerButton} />
              {multiline && ownerButton && (
                <p className="m-0 mt-1">{ownerButton}</p>
              )}
            </>
          ) : (
            <p className="m-0 text-ink-muted">
              {untitled}
              {ownerButton}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 not-empty:mt-1.5 not-empty:mb-1">
        {pills}
        {active && (
          <>
            <button
              type="button"
              style={{ anchorName: attachAnchor }}
              aria-label="Attach something"
              title="Attach something (/)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setOpen({ type: "attach", kind: null })}
              className="flex size-9 cursor-pointer items-center justify-center rounded-full border border-line-strong text-2xl/none text-ink-muted hover:border-navy hover:text-navy"
            >
              +
            </button>
            {tools}
          </>
        )}
      </div>

      {open?.type === "attach" && (
        <AttachDialog
          anchor={attachAnchor}
          kind={open.kind}
          attached={new Set(attachments.map(attachmentKey))}
          onPick={(picked) => {
            close();
            onAttach(picked);
          }}
          onFiles={(files) => {
            close();
            onFiles(files);
          }}
          onClose={close}
        />
      )}
      {open?.type === "owner" && (
        <Popover
          title="Whose item is this?"
          anchor={ownerAnchor}
          onClose={close}
        >
          <PartyPicker
            // Whoever is signed in, until the item is added, has no ID here.
            selected={
              !owner
                ? [NOBODY]
                : owner.id || owner.kind === "TEXT"
                  ? [owner]
                  : []
            }
            nobody
            onPick={async (p) => {
              if (await pickOwner(p)) close();
            }}
          />
        </Popover>
      )}
    </div>
  );
}

/**
 * Where in the Markdown a click on the text it shows as landed, or null when that
 * can't be told, as where the same words are there twice.
 */
function sourceOffset(e: MouseEvent, source: string): number | null {
  const at = document.caretPositionFromPoint?.(e.clientX, e.clientY);
  if (at?.offsetNode.nodeType !== Node.TEXT_NODE) return null;
  const shown = at.offsetNode.textContent ?? "";
  const start = source.indexOf(shown);
  return start >= 0 && source.lastIndexOf(shown) === start
    ? start + at.offset
    : null;
}

interface Choice {
  key: string;
  label: string;
  hint: string;
  icon?: ReactNode;
  choose: () => void;
}

function Field({
  area,
  place,
  text,
  onText,
  active,
  placeholder,
  onFocus,
  onDone,
  onCommand,
  onPerson,
  onEnter,
  onEmptyBackspace,
  onShift,
}: {
  area: React.RefObject<HTMLTextAreaElement | null>;
  place: Place;
  text: string;
  onText: (text: string) => void;
  active: boolean;
  placeholder: string;
  onFocus: () => void;
  onDone: () => void;
  onCommand: (command: Command) => void;
  onPerson: (person: Party) => void;
  onEnter: () => void;
  onEmptyBackspace: () => void;
  onShift?: (by: 1 | -1) => void;
}) {
  const { people, step } = useDoc();
  const own = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(area, () => own.current!);
  const [caret, setCaret] = useState(0);
  const [marked, setMarked] = useState(0);
  /** The start of a shortcut that Escape has made ordinary text. */
  const [dismissed, setDismissed] = useState<number | null>(null);
  // Where to put the caret after a change made here rather than by the browser.
  const nextCaret = useRef<number | null>(null);
  const before = useRef({ start: 0, end: 0 });

  useLayoutEffect(() => {
    const el = own.current;
    if (!el) return;
    if (nextCaret.current !== null) {
      el.setSelectionRange(nextCaret.current, nextCaret.current);
      nextCaret.current = null;
    }
    if (window.CSS?.supports?.("field-sizing", "content")) return;
    // As tall as what is in it, where the stylesheet can't do that.
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const found = active ? findTrigger(text, caret) : null;
  const trigger = found && found.start !== dismissed ? found : null;
  /** Take the shortcut out of the text, then do what it says. */
  const using = (act: () => void) => () => {
    if (!trigger) return;
    const rest = withoutTrigger(text, trigger);
    nextCaret.current = rest.caret;
    setCaret(rest.caret);
    onText(rest.text);
    act();
  };
  const choices: Choice[] = !trigger
    ? []
    : trigger.sign === "/"
      ? matchCommands(trigger.query).map((c) => ({
          key: c.name,
          label: c.label,
          hint: `/${c.name}`,
          icon: c.action.type === "attach" && <KindIcon kind={c.action.kind} />,
          choose: using(() => onCommand(c)),
        }))
      : matchPeople(people, trigger.query).map((p) => ({
          key: partyKey(p),
          label: p.name,
          hint:
            p.kind === "TEXT"
              ? "Use this name"
              : p.kind === "CONTACT"
                ? "Contact"
                : "",
          choose: using(() => onPerson(p)),
        }));
  const current = Math.min(marked, choices.length - 1);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const { selectionStart: start, selectionEnd: end } = e.currentTarget;
    before.current = { start, end };
    if (e.nativeEvent.isComposing) return;
    const does = (act: () => void) => {
      e.preventDefault();
      act();
    };
    if (trigger && choices.length > 0) {
      const n = choices.length;
      if (e.key === "ArrowDown")
        return does(() => setMarked((current + 1) % n));
      if (e.key === "ArrowUp")
        return does(() => setMarked((current + n - 1) % n));
      if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab")
        return does(choices[current].choose);
      if (e.key === "Escape") return does(() => setDismissed(trigger.start));
      const command =
        e.key === " " && trigger.sign === "/" && commandFor(trigger.query);
      if (command) return does(using(() => onCommand(command)));
    }
    if (e.key === "Enter" && !e.shiftKey)
      return does(e.metaKey || e.ctrlKey ? onDone : onEnter);
    if (e.key === "Escape") return does(onDone);
    if (e.key === "Backspace" && text === "") return does(onEmptyBackspace);
    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : null;
    if (by === null || e.shiftKey) return;
    if (e.altKey) return onShift && does(() => onShift(by));
    // The browser takes the caret to the very start or end first.
    if (start === end && start === (by === -1 ? 0 : text.length))
      does(() => step(place, by));
  };

  return (
    <div className="relative max-w-full min-w-0 flex-1 supports-[field-sizing:content]:flex-initial">
      <textarea
        ref={own}
        aria-label={place === "new" ? "New item" : "Item"}
        placeholder={placeholder}
        value={text}
        rows={1}
        maxLength={20_000}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onChange={(e) => {
          // A new line in a list starts its next item, as in the app.
          const edit = continueList(text, e.target.value, before.current);
          const next = edit?.text ?? e.target.value;
          const at = edit?.selection.start ?? e.target.selectionStart;
          if (edit) nextCaret.current = at;
          setCaret(at);
          setMarked(0);
          if (!findTrigger(next, at)) setDismissed(null);
          onText(next);
        }}
        className="block field-sizing-content w-full max-w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-ink placeholder:text-ink-muted focus:outline-none supports-[field-sizing:content]:w-auto"
      />
      {choices.length > 0 && (
        <ul
          role="listbox"
          aria-label={trigger?.sign === "@" ? "People" : "Shortcuts"}
          className="absolute top-full left-0 z-10 m-0 mt-1 w-80 max-w-[80vw] list-none rounded-xl border border-line bg-surface p-1 text-base shadow-xl"
        >
          {choices.map((c, i) => (
            <li
              key={c.key}
              role="option"
              aria-selected={i === current}
              // Pressing it must not take the focus from the text.
              onMouseDown={(e) => e.preventDefault()}
              onClick={c.choose}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 hover:bg-surface-raised",
                i === current && "bg-surface-sunken",
              )}
            >
              {c.icon}
              <span className="min-w-0 flex-1 truncate">{c.label}</span>
              <span className="text-sm text-ink-muted">{c.hint}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
