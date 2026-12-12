import { useEffect, useRef } from "react";

import { continueList } from "../../lib/markdown";
import { cn } from "../../lib/tw";
import Markdown, { InlineMarkdown } from "./Markdown";
import type { MeetingSession } from "./session";
import TextConflict from "./TextConflict";
import { splitTopic } from "./textState";
import { useTopicText } from "./useTopicText";

/**
 * A topic's text: large to read, and a click (or `e`) to write in. It saves as you type,
 * and what is typed is kept, even off screen, until it has saved. Mount one per topic
 * (`key`).
 */
export default function TopicText({
  session,
  topicId,
  text: remote,
  editing,
  onEdit,
  onSay,
}: {
  session: MeetingSession;
  topicId: string;
  text: string;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onSay: (message: string) => void;
}) {
  const { state, dispatch, save, status } = useTopicText(
    session,
    topicId,
    remote,
    onSay,
  );
  const { title, body } = splitTopic(state.text);

  return (
    <div>
      {editing ? (
        <Editor
          text={state.text}
          onChange={(text) => dispatch({ type: "edit", text })}
          onDone={() => {
            void save();
            onEdit(false);
          }}
        />
      ) : (
        <div
          // A click anywhere in the text edits it; links in it still work.
          onClick={(e) => {
            if ((e.target as Element).closest("a")) return;
            if (window.getSelection()?.toString()) return;
            onEdit(true);
          }}
          className="-mx-4 cursor-text rounded-xl px-4 py-2 hover:bg-surface-raised"
        >
          <h1
            className={cn(
              "m-0 text-4xl/tight font-bold wrap-break-word text-ink-strong",
              !title && "font-normal text-ink-muted",
            )}
          >
            {title ? (
              <InlineMarkdown text={firstLine(state.text)} />
            ) : (
              "Untitled"
            )}
          </h1>
          <div className="mt-4 text-2xl/relaxed">
            {body.trim() ? (
              <Markdown text={body} />
            ) : (
              <button
                type="button"
                className="cursor-text text-ink-muted"
                onClick={() => onEdit(true)}
              >
                Click to add notes
              </button>
            )}
          </div>
        </div>
      )}
      {state.conflict && <TextConflict dispatch={dispatch} />}
      {(editing || state.failed) && status && (
        <p className="mt-1 mb-0 text-sm text-ink-muted" aria-live="polite">
          {status}
        </p>
      )}
    </div>
  );
}

/** The first line as written, less what would make it a heading or a list item. */
function firstLine(text: string): string {
  return (text.split(/\r\n|\r|\n/).find((l) => l.trim()) ?? "")
    .trim()
    .replace(/^(#{1,2}|[-*]|\d+\.|>) +/, "");
}

function Editor({
  text,
  onChange,
  onDone,
}: {
  text: string;
  onChange: (text: string) => void;
  onDone: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Where to put the cursor after a change made here rather than by the browser.
  const caret = useRef<number | null>(null);
  const before = useRef({ start: 0, end: 0 });

  useEffect(() => {
    const el = ref.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (caret.current !== null) {
      el.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
    // As tall as what is in it.
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 4}px`;
  }, [text]);

  return (
    <textarea
      ref={ref}
      aria-label="Topic and notes"
      placeholder={"Topic\n\n- Notes"}
      value={text}
      rows={4}
      onKeyDown={(e) => {
        const { selectionStart: start, selectionEnd: end } = e.currentTarget;
        before.current = { start, end };
        if (
          e.key === "Escape" ||
          (e.key === "Enter" && (e.metaKey || e.ctrlKey))
        ) {
          e.preventDefault();
          onDone();
        }
      }}
      onChange={(e) => {
        // Enter in a list starts its next item, as in the app.
        const edit = continueList(text, e.target.value, before.current);
        if (edit) caret.current = edit.selection.start;
        onChange(edit?.text ?? e.target.value);
      }}
      onBlur={onDone}
      className="-mx-4 block w-[calc(100%+2rem)] resize-none overflow-hidden rounded-xl border-2 border-navy bg-surface px-3.5 py-1.5 text-2xl/relaxed text-ink focus:outline-none"
    />
  );
}
