// The state of one topic's text editor while a meeting runs: what the member has typed,
// what the API last had, and the version to save against. Pure, so the rules that keep a
// member's text safe can be tested: nothing the member typed is dropped, and what someone else
// saved is never replaced without the member choosing to.

// How long after the last keystroke the text is saved (it is saved at once on leaving the field).
export const SAVE_DELAY_MS = 1500;

export type TextState = {
  // What is in the editor.
  text: string;
  // The text as the API last had it.
  saved: string;
  // The topic's version to save against.
  version: number;
  // The text being sent, while a save is under way.
  sending: string | null;
  // Someone else saved this topic's text since this editor loaded them: the member's text is kept.
  conflict: boolean;
  // A save failed for another reason (offline, …); the text is kept and will be tried again.
  failed: boolean;
};

export type TextEvent =
  | { type: 'edit'; text: string }
  | { type: 'saveStarted' }
  | { type: 'saved'; version: number }
  // The API refused the save because the topic has changed: `latest` is what it has now.
  | { type: 'conflicted'; text: string; version: number }
  | { type: 'failed' }
  // The topic as the meeting last read it (a poll, a refresh).
  | { type: 'remote'; text: string; version: number }
  // Take the API's text in place of the member's.
  | { type: 'discard' }
  // The member chose to keep their text over what someone else saved: it can be saved again.
  | { type: 'keepMine' };

export const initialText = (text: string, version: number): TextState => ({
  text,
  saved: text,
  version,
  sending: null,
  conflict: false,
  failed: false,
});

export const isDirty = (s: TextState): boolean => s.text !== s.saved;

// Whether a save should go out now: there is something to send, none is under way, and the
// member hasn't yet decided what to do about a conflict.
export const canSave = (s: TextState): boolean => isDirty(s) && s.sending === null && !s.conflict;

export function textReducer(s: TextState, e: TextEvent): TextState {
  switch (e.type) {
    case 'edit':
      return { ...s, text: e.text, failed: false };
    case 'saveStarted':
      return { ...s, sending: s.text, failed: false };
    case 'saved': {
      // Typing during the save stays: it is still unsaved.
      const sent = s.sending ?? s.text;
      return { ...s, saved: sent, version: e.version, sending: null, conflict: false, failed: false };
    }
    case 'conflicted':
      // Keep the text. Take the new version and what the API has, so saving again (the
      // member's choice) goes through and the editor knows the text differs from it.
      // (If the text is now what the API has, there is nothing to decide.)
      return { ...s, saved: e.text, version: e.version, sending: null, conflict: s.text !== e.text };
    case 'failed':
      return { ...s, sending: null, failed: true };
    case 'remote': {
      // Older than what this editor already has (a slow poll), or the same: nothing new.
      if (e.version <= s.version) return s;
      // The member is typing, or a save is in flight: leave the text, and let the save find
      // out (it will conflict if the text changed).
      if (isDirty(s) || s.sending !== null) return s;
      // The same but for spaces at the ends, which the API trims: not while they may be typing.
      if (e.text.trim() === s.text.trim()) return { ...s, version: e.version, conflict: false };
      return { ...s, text: e.text, saved: e.text, version: e.version, conflict: false };
    }
    case 'keepMine':
      return { ...s, conflict: false };
    case 'discard':
      return { ...s, text: s.saved, conflict: false, failed: false };
  }
}
