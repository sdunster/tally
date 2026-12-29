// An agenda item's text as it is being written, apart from the editors so the promise they make
// can be tested: nothing typed is dropped, and what someone else saved is never replaced
// without the member choosing to.

// The API's limit on an item's text; the Markdown counts toward it.
export const MAX_TEXT = 20_000;

// How long after the last keystroke the text is saved (it is saved at once on leaving it).
export const SAVE_DELAY_MS = 1500;

export type TextState = {
  // What is in the editor.
  text: string;
  // The text as the API last had it, which `text` was typed over.
  saved: string;
  // The text being sent, while a save is under way.
  sending: string | null;
  // Someone else changed the text under this edit, which is kept until the member chooses.
  conflict: boolean;
  // The last save failed for another reason (offline, …); the text is kept.
  failed: boolean;
};

export type TextEvent =
  | { type: 'edit'; text: string }
  | { type: 'sending' }
  | { type: 'saved' }
  | { type: 'failed' }
  // What the API has now, from a refresh or another change to the item. Never one older than
  // was last given.
  | { type: 'remote'; text: string }
  // The save found someone else's text there.
  | { type: 'conflicted'; text: string }
  | { type: 'keepMine' }
  | { type: 'useTheirs' };

// `draft` is text typed earlier and not yet saved, and `base` the text it was typed over, or
// null if that was in conflict.
export const initialText = (saved: string, draft = saved, base: string | null = saved): TextState => ({
  text: draft,
  saved,
  sending: null,
  conflict: draft !== saved && base !== saved,
  failed: false,
});

export const isDirty = (s: TextState): boolean => s.text !== s.saved;

// Whether a save could go out now.
export const canSave = (s: TextState): boolean =>
  isDirty(s) && s.sending === null && !s.conflict && s.text.length <= MAX_TEXT;

export function textReducer(s: TextState, e: TextEvent): TextState {
  switch (e.type) {
    case 'edit':
      return { ...s, text: e.text, failed: false };
    case 'sending':
      return { ...s, sending: s.text, failed: false };
    case 'saved':
      // What was typed during the save is still unsaved.
      return { ...s, saved: s.sending ?? s.text, sending: null, failed: false };
    case 'failed':
      return { ...s, sending: null, failed: true };
    case 'remote':
      // While typing, leave it: the save finds out whether the text really changed.
      if (isDirty(s) || s.sending !== null || kept(s.text) === e.text) return s;
      return { ...s, text: e.text, saved: e.text, conflict: false };
    case 'conflicted':
      return { ...s, saved: e.text, sending: null, conflict: s.text !== e.text };
    case 'keepMine':
      return { ...s, conflict: false };
    case 'useTheirs':
      return { ...s, text: s.saved, conflict: false, failed: false };
  }
}

// The API keeps text exactly as written, except that nothing but spaces is no text.
const kept = (text: string): string => (text.trim() ? text : '');

// What saving `text`, typed over `base`, means for an item whose text is now `current`: nothing
// to do, save it, or ask first, as someone else has changed it.
export function judgeText(current: string, text: string, base: string): 'same' | 'save' | 'conflict' {
  if (current === kept(text)) return 'same';
  return current === kept(base) ? 'save' : 'conflict';
}
