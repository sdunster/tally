import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { isRetryable } from '@/uploads/upload';

import { canSave, initialText, isDirty, SAVE_DELAY_MS, textReducer } from '../topicText';
import type { AgendaItem } from '../types';
import { TextConflict, type MeetingSession } from './session';

// How long until text that couldn't be saved (no signal, say) is tried again.
const RETRY_MS = 10_000;

// An item's text as the member is writing it. It saves a moment after typing stops and when
// `save` is called on leaving. It never replaces what was typed: a newer version from the
// meeting's refresh is ignored while there is unsaved text, and if someone else changed the
// text first, the member's stays until they choose. `keep` says whether the text may be
// saved: an item with nothing in it can't be.
export function useTopicText(session: MeetingSession, item: AgendaItem, keep: (text: string) => boolean) {
  const { id, text, version } = item;
  const [state, dispatch] = useReducer(textReducer, undefined, () => initialText(text, version));
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const latest = useRef({ state, keep });
  useEffect(() => {
    latest.current = { state, keep };
  });

  useEffect(() => {
    dispatch({ type: 'remote', text, version });
  }, [text, version]);

  const save = useCallback(async () => {
    const { state: s, keep: may } = latest.current;
    if (!canSave(s) || !may(s.text)) return;
    // Marked under way at once, so leaving the field and the timer can't both send it.
    latest.current = { state: { ...s, sending: s.text }, keep: may };
    dispatch({ type: 'saveStarted' });
    setError(null);
    try {
      const saved = await session.saveText(id, s.text, s.saved);
      dispatch({ type: 'saved', version: saved.version });
    } catch (e) {
      if (e instanceof TextConflict) {
        dispatch({ type: 'conflicted', text: e.item.text, version: e.item.version });
        return;
      }
      setError({ message: e instanceof Error ? e.message : 'Something went wrong.', retry: isRetryable(e) });
      dispatch({ type: 'failed' });
    }
  }, [session, id]);

  useEffect(() => {
    // A refusal would only be repeated.
    if (!canSave(state) || (state.failed && !error?.retry)) return;
    const timer = setTimeout(save, state.failed ? RETRY_MS : SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state, error, save]);

  // Leaving the screen with text not yet saved sends it.
  useEffect(() => () => void save(), [save]);

  const keepMine = useCallback(() => {
    latest.current = { ...latest.current, state: { ...latest.current.state, conflict: false } };
    dispatch({ type: 'keepMine' });
    void save();
  }, [save]);

  return {
    text: state.text,
    edit: useCallback((next: string) => dispatch({ type: 'edit', text: next }), []),
    save,
    conflict: state.conflict,
    useTheirs: useCallback(() => dispatch({ type: 'discard' }), []),
    keepMine,
    // Not saved, and not about to be without help or a connection.
    failed: state.failed && isDirty(state) ? (error?.message ?? 'Something went wrong.') : null,
  };
}
