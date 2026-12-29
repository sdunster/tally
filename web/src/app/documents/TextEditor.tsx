import { useLayoutEffect, useRef, type KeyboardEvent } from "react";

import {
  applyFormat,
  continueList,
  type Edit,
  type FormatAction,
  type Selection,
} from "@tally/core/markdown";
import { difference } from "./difference";
import { MAX_CONTENT } from "./files";

const BUTTONS: {
  action: FormatAction;
  label: string;
  sign: string;
  className?: string;
}[] = [
  { action: "bold", label: "Bold", sign: "B", className: "font-bold" },
  { action: "italic", label: "Italic", sign: "I", className: "italic" },
  {
    action: "strike",
    label: "Strikethrough",
    sign: "S",
    className: "line-through",
  },
  { action: "code", label: "Inline code", sign: "‹›" },
  { action: "heading", label: "Heading", sign: "H", className: "font-bold" },
  { action: "bullet", label: "Bulleted list", sign: "• List" },
  { action: "numbered", label: "Numbered list", sign: "1. List" },
  { action: "quote", label: "Quote", sign: "Quote" },
  { action: "codeBlock", label: "Code block", sign: "{ }" },
  { action: "link", label: "Link", sign: "Link" },
];

const SHORTCUTS: Record<string, FormatAction> = {
  b: "bold",
  i: "italic",
  k: "link",
};

/** Markdown, with the app's formatting buttons above it. */
export default function TextEditor({
  label,
  placeholder,
  text,
  onText,
}: {
  label: string;
  placeholder: string;
  text: string;
  onText: (text: string) => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  // Where the selection goes once a change made here has rendered.
  const next = useRef<Selection | null>(null);

  useLayoutEffect(() => {
    if (!next.current) return;
    area.current?.setSelectionRange(next.current.start, next.current.end);
    next.current = null;
  }, [text]);

  const apply = (edit: Edit) => {
    const el = area.current;
    // Markup counts toward the limit: an edit that would go over is left out.
    if (!el || edit.text.length > MAX_CONTENT || edit.text === text) return;
    el.focus();
    next.current = edit.selection;
    // Typed in as the browser would, where it can, so that undo takes it back.
    const { start, end, insert } = difference(text, edit.text);
    el.setSelectionRange(start, end);
    const typed = insert
      ? document.execCommand?.("insertText", false, insert)
      : document.execCommand?.("delete");
    if (!typed) onText(edit.text);
  };

  const selection = (): Selection => ({
    start: area.current?.selectionStart ?? 0,
    end: area.current?.selectionEnd ?? 0,
  });
  const format = (action: FormatAction) =>
    apply(applyFormat(action, text, selection()));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.altKey || e.shiftKey) return;
    const modified = e.metaKey || e.ctrlKey;
    const action = modified && SHORTCUTS[e.key.toLowerCase()];
    if (action) {
      e.preventDefault();
      format(action);
      return;
    }
    const at = selection();
    if (e.key !== "Enter" || modified || at.start !== at.end) return;
    // Return at the end of a list item starts the next one, as in the app.
    const typed = `${text.slice(0, at.start)}\n${text.slice(at.start)}`;
    const edit = continueList(text, typed, at);
    if (!edit) return;
    e.preventDefault();
    apply(edit);
  };

  return (
    <div className="overflow-hidden rounded-lg border border-line focus-within:border-menu focus-within:ring-2 focus-within:ring-menu/25">
      <div
        role="group"
        aria-label="Formatting"
        className="flex flex-wrap border-b border-line-faint bg-surface-raised p-1"
      >
        {BUTTONS.map((b) => (
          <button
            key={b.action}
            type="button"
            aria-label={b.label}
            title={b.label}
            // Pressing it must not take the selection from the text.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format(b.action)}
            className={`min-w-9 cursor-pointer rounded px-2 py-1 text-ink hover:bg-surface-sunken ${b.className ?? ""}`}
          >
            {b.sign}
          </button>
        ))}
      </div>
      <textarea
        ref={area}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        maxLength={MAX_CONTENT}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={onKeyDown}
        className="block field-sizing-content min-h-80 w-full resize-y border-0 bg-surface px-4 py-3 text-lg/relaxed text-ink placeholder:text-ink-muted focus:outline-none"
      />
    </div>
  );
}
