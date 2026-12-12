// Text edits for the note editor's formatting toolbar and list continuation. Each is a
// pure function from the text and the selection to the new text and selection, so the
// screen only has to apply the result. Selections are RN's: `start` is the caret when
// `start === end`.

export type Selection = { start: number; end: number };
export type Edit = { text: string; selection: Selection };

const LINK_PLACEHOLDER = "https://";

function clamp(text: string, selection: Selection): Selection {
  const start = Math.min(
    Math.max(0, Math.min(selection.start, selection.end)),
    text.length,
  );
  const end = Math.min(
    Math.max(0, Math.max(selection.start, selection.end)),
    text.length,
  );
  return { start, end };
}

const lineStartOf = (text: string, pos: number) =>
  pos === 0 ? 0 : text.lastIndexOf("\n", pos - 1) + 1;

function lineEndOf(text: string, pos: number) {
  const i = text.indexOf("\n", pos);
  return i < 0 ? text.length : i;
}

type Line = { start: number; end: number; text: string };

// The lines a selection touches. A selection that ends at the very start of a line
// doesn't touch it.
function selectedLines(text: string, { start, end }: Selection): Line[] {
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const lines: Line[] = [];
  for (let at = lineStartOf(text, start); ;) {
    const lineEnd = lineEndOf(text, at);
    lines.push({ start: at, end: lineEnd, text: text.slice(at, lineEnd) });
    if (lineEnd >= last || lineEnd >= text.length) break;
    at = lineEnd + 1;
  }
  return lines;
}

type Replacement = { at: number; remove: number; insert: string };

// Applies replacements (ascending, not overlapping) and carries the selection along:
// a position after one moves by its change, one inside the removed text lands after
// what replaced it.
function replace(
  text: string,
  selection: Selection,
  edits: Replacement[],
): Edit {
  let out = "";
  let from = 0;
  for (const e of edits) {
    out += text.slice(from, e.at) + e.insert;
    from = e.at + e.remove;
  }
  out += text.slice(from);
  const map = (pos: number) => {
    let delta = 0;
    for (const e of edits) {
      if (pos >= e.at + e.remove) delta += e.insert.length - e.remove;
      else if (pos >= e.at) return e.at + delta + e.insert.length;
    }
    return pos + delta;
  };
  return {
    text: out,
    selection: { start: map(selection.start), end: map(selection.end) },
  };
}

// Wraps the selection in `marker` (`**`, `*`, `~~`, `` ` ``), or puts the pair at the
// caret with the caret between. If the selection is already wrapped, whether the markers
// are inside it or just outside, they come off. A lone `*` doesn't count as wrapped when
// it's part of `**`.
export function toggleWrap(
  text: string,
  selection: Selection,
  marker: string,
): Edit {
  const { start, end } = clamp(text, selection);
  const m = marker.length;
  const before = text.slice(0, start);
  const inner = text.slice(start, end);
  const after = text.slice(end);
  const lone = marker === "*";
  const insideWrapped =
    inner.length >= 2 * m &&
    inner.startsWith(marker) &&
    inner.endsWith(marker) &&
    !(lone && (inner[1] === "*" || inner[inner.length - 2] === "*"));
  const outsideWrapped =
    before.endsWith(marker) &&
    after.startsWith(marker) &&
    !(lone && (before[before.length - 2] === "*" || after[1] === "*"));

  if (start !== end && insideWrapped) {
    return {
      text: before + inner.slice(m, inner.length - m) + after,
      selection: { start, end: end - 2 * m },
    };
  }
  if (outsideWrapped) {
    return {
      text: before.slice(0, before.length - m) + inner + after.slice(m),
      selection: { start: start - m, end: end - m },
    };
  }
  return {
    text: before + marker + inner + marker + after,
    selection: { start: start + m, end: end + m },
  };
}

const HEADING_CYCLE = ["", "# ", "## "];

// Cycles the line with the caret through no heading, `# ` and `## `.
export function cycleHeading(text: string, selection: Selection): Edit {
  const sel = clamp(text, selection);
  const at = lineStartOf(text, sel.start);
  const line = text.slice(at, lineEndOf(text, at));
  const current = /^#{1,2} /.exec(line)?.[0] ?? "";
  const next =
    HEADING_CYCLE[(HEADING_CYCLE.indexOf(current) + 1) % HEADING_CYCLE.length];
  return replace(text, sel, [{ at, remove: current.length, insert: next }]);
}

export type LineKind = "bullet" | "numbered" | "quote";

const KIND: Record<LineKind, RegExp> = {
  bullet: /^([ \t]*)[-*] /,
  numbered: /^([ \t]*)\d+\. /,
  quote: /^()>[ ]?/,
};
const LIST = /^([ \t]*)(?:[-*] |\d+\. )/;

// Toggles a bullet, number or quote prefix on every selected line. If every line has it,
// it comes off; otherwise it goes on the lines without it (a number replaces another
// list marker, and numbered lines count up from 1). Blank lines are skipped when
// several are selected.
export function toggleLinePrefix(
  text: string,
  selection: Selection,
  kind: LineKind,
): Edit {
  const sel = clamp(text, selection);
  const lines = selectedLines(text, sel);
  const filled = lines.filter((l) => l.text.trim());
  const targets = filled.length > 0 ? filled : lines;
  const has = (l: Line) => KIND[kind].exec(l.text);
  const edits: Replacement[] = [];

  if (targets.every(has)) {
    for (const l of targets) {
      const m = has(l)!;
      edits.push({
        at: l.start + m[1].length,
        remove: m[0].length - m[1].length,
        insert: "",
      });
    }
  } else {
    let n = 1;
    for (const l of targets) {
      const prefix =
        kind === "bullet" ? "- " : kind === "quote" ? "> " : `${n}. `;
      if (kind === "quote") {
        if (!has(l)) edits.push({ at: l.start, remove: 0, insert: prefix });
      } else if (kind === "numbered" || !has(l)) {
        const existing = LIST.exec(l.text);
        const indent = existing?.[1].length ?? 0;
        edits.push({
          at: l.start + indent,
          remove: existing ? existing[0].length - indent : 0,
          insert: prefix,
        });
      }
      n++;
    }
  }
  return replace(text, sel, edits);
}

// Puts the selected lines in a code block, or takes the fences off if they're already
// around them. With nothing selected it inserts an empty block, caret inside.
export function toggleCodeBlock(text: string, selection: Selection): Edit {
  const sel = clamp(text, selection);
  if (sel.start === sel.end) {
    const before = text.slice(0, sel.start);
    const after = text.slice(sel.end);
    const lead = before && !before.endsWith("\n") ? "\n" : "";
    const trail = after && !after.startsWith("\n") ? "\n" : "";
    return {
      text: `${before}${lead}\`\`\`\n\n\`\`\`${trail}${after}`,
      selection: {
        start: sel.start + lead.length + 4,
        end: sel.start + lead.length + 4,
      },
    };
  }
  const lines = selectedLines(text, sel);
  const first = lines[0];
  const last = lines[lines.length - 1];
  const above =
    first.start > 0
      ? text.slice(lineStartOf(text, first.start - 1), first.start - 1)
      : null;
  const below =
    last.end < text.length
      ? text.slice(last.end + 1, lineEndOf(text, last.end + 1))
      : null;
  if (above === "```" && below === "```") {
    return replace(text, sel, [
      { at: first.start - 4, remove: 4, insert: "" },
      { at: last.end, remove: 4, insert: "" },
    ]);
  }
  return {
    text: `${text.slice(0, first.start)}\`\`\`\n${text.slice(first.start, last.end)}\n\`\`\`${text.slice(last.end)}`,
    selection: { start: sel.start + 4, end: sel.end + 4 },
  };
}

// Makes the selection `[selection](https://)` with the caret where the address goes. With
// nothing selected the caret is in the brackets, for the text.
export function insertLink(text: string, selection: Selection): Edit {
  const { start, end } = clamp(text, selection);
  const label = text.slice(start, end);
  const out = `${text.slice(0, start)}[${label}](${LINK_PLACEHOLDER})${text.slice(end)}`;
  const caret = label
    ? start + 1 + label.length + 2 + LINK_PLACEHOLDER.length
    : start + 1;
  return { text: out, selection: { start: caret, end: caret } };
}

// Where `\n` was inserted to turn `prev` into `next`, or -1 if that isn't the change.
// `hint` is the last selection seen, which settles where in a run of newlines it went.
function insertedNewline(prev: string, next: string, hint?: Selection): number {
  if (next.length !== prev.length + 1) return -1;
  const fits = (i: number) =>
    i >= 0 && next[i] === "\n" && next.slice(0, i) + next.slice(i + 1) === prev;
  for (const guess of hint ? [hint.start, hint.start - 1] : [])
    if (fits(guess)) return guess;
  let i = 0;
  while (i < prev.length && prev[i] === next[i]) i++;
  return fits(i) ? i : -1;
}

const ITEM = /^([ \t]*)([-*] |\d+\. )(.*)$/;
const QUOTE = /^(>[ ]?)(.*)$/;

// Return pressed at the end of a bullet, numbered or quote line: the next line starts with
// the same marker (numbers count up), and on an empty item the marker goes instead, ending
// the list. Works out whether Return was pressed from the change in text (`prev` to `next`),
// and returns null when it wasn't, or for anything else (in a code fence, mid-line, a line
// that isn't an item), so the text stays as typed.
export function continueList(
  prev: string,
  next: string,
  previousSelection?: Selection,
): Edit | null {
  const at = insertedNewline(prev, next, previousSelection);
  if (at < 0 || (at < prev.length && prev[at] !== "\n")) return null;
  const lineStart = lineStartOf(prev, at);
  const fences = prev
    .slice(0, lineStart)
    .split("\n")
    .filter((l) => l.startsWith("```")).length;
  if (fences % 2 === 1) return null;

  const line = prev.slice(lineStart, at);
  const item = ITEM.exec(line);
  const quote = item ? null : QUOTE.exec(line);
  const marker = item ? item[2] : quote?.[1];
  const content = item ? item[3] : quote?.[2];
  if (marker === undefined || content === undefined) return null;

  if (!content.trim()) {
    return {
      text: prev.slice(0, lineStart) + prev.slice(at),
      selection: { start: lineStart, end: lineStart },
    };
  }
  const numbered = /^\d+/.exec(marker);
  const nextMarker =
    (item?.[1] ?? "") + (numbered ? `${Number(numbered[0]) + 1}. ` : marker);
  const caret = at + 1 + nextMarker.length;
  return {
    text: `${prev.slice(0, at)}\n${nextMarker}${prev.slice(at)}`,
    selection: { start: caret, end: caret },
  };
}

export type FormatAction =
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "heading"
  | "bullet"
  | "numbered"
  | "quote"
  | "codeBlock"
  | "link";

// What each toolbar button does.
export function applyFormat(
  action: FormatAction,
  text: string,
  selection: Selection,
): Edit {
  switch (action) {
    case "bold":
      return toggleWrap(text, selection, "**");
    case "italic":
      return toggleWrap(text, selection, "*");
    case "strike":
      return toggleWrap(text, selection, "~~");
    case "code":
      return toggleWrap(text, selection, "`");
    case "heading":
      return cycleHeading(text, selection);
    case "bullet":
    case "numbered":
    case "quote":
      return toggleLinePrefix(text, selection, action);
    case "codeBlock":
      return toggleCodeBlock(text, selection);
    case "link":
      return insertLink(text, selection);
  }
}
