/**
 * The state of the topic text editor, apart from the editor so its promise can be
 * tested: nothing typed is dropped, and what someone else saved is never replaced
 * without the person choosing to. The app's is app/src/agendas/topicText.ts.
 */
import { parseInline } from "@tally/core/markdown";

/** The API's limit on a topic's text. */
export const MAX_TEXT = 20_000;

/** How long after the last keystroke text is saved. */
export const SAVE_DELAY_MS = 1_200;

export interface TextState {
  text: string;
  /** The text as the API last had it. */
  saved: string;
  /** The text being sent, while a save is under way. */
  sending: string | null;
  /** Someone else changed the text under this edit, which is kept. */
  conflict: boolean;
  /** The last save failed (offline, …); it can be tried again. */
  failed: boolean;
}

export type TextEvent =
  | { type: "edit"; text: string }
  | { type: "sending" }
  | { type: "saved" }
  | { type: "failed" }
  /** What the API has now, from a poll or another change to the topic. */
  | { type: "remote"; text: string }
  /** The save found someone else's text there. */
  | { type: "conflicted"; text: string }
  | { type: "keepMine" }
  | { type: "useTheirs" };

/** `base` is the text the draft was typed over, or null if that was in conflict. */
export const initialText = (
  saved: string,
  draft = saved,
  base: string | null = saved,
): TextState => ({
  text: draft,
  saved,
  sending: null,
  conflict: draft !== saved && base !== saved,
  failed: false,
});

export const isDirty = (s: TextState) => s.text !== s.saved;

export const canSave = (s: TextState) =>
  isDirty(s) && s.sending === null && !s.conflict && s.text.length <= MAX_TEXT;

export function textReducer(s: TextState, e: TextEvent): TextState {
  switch (e.type) {
    case "edit":
      return { ...s, text: e.text, failed: false };
    case "sending":
      return { ...s, sending: s.text, failed: false };
    case "saved":
      return { ...s, saved: s.sending ?? s.text, sending: null, failed: false };
    case "failed":
      return { ...s, sending: null, failed: true };
    case "remote":
      // While typing, leave it: the save finds out whether the text really changed.
      return isDirty(s) || s.sending !== null || e.text === s.saved
        ? s
        : { ...s, text: e.text, saved: e.text };
    case "conflicted":
      return {
        ...s,
        saved: e.text,
        sending: null,
        conflict: s.text !== e.text,
      };
    case "keepMine":
      return { ...s, conflict: false };
    case "useTheirs":
      return { ...s, text: s.saved, conflict: false, failed: false };
  }
}

/** Plain text as Markdown that shows as typed, for a name put into a topic. */
export function escapeMarkdown(text: string): string {
  return parseInline(text).every((n) => n.type === "text") &&
    !/^\s*(#|>|[-*] |\d+\. |```)/.test(text) &&
    !text.includes("\\")
    ? text
    : text.replace(/[*_`~[\]#>\-\\]/g, "\\$&");
}
