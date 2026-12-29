import { canSave, initialText, isDirty, RETRY_MS, SAVE_DELAY_MS, textReducer } from '@tally/core/meetings';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { isRetryable } from '@/uploads/upload';

import type { AgendaItem } from '../types';
import { TextConflict, type MeetingSession } from './session';

// An item's text as the member is writing it. It saves a moment after typing stops and when
// `save` is called on leaving. It never replaces what was typed: a newer version from the
// meeting's refresh is ignored while there is unsaved text, and if someone else changed the
// text first, the member's stays until they choose. `keep` says whether the text may be
// saved: an item with nothing in it can't be.
export function useTopicText(session: MeetingSession, item: AgendaItem, keep: (text: string) => boolean) {
  const { id, text, version } = item;
  const [state, dispatch] = useReducer(textReducer, undefined, () => initialText(text));
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const latest = useRef({ state, keep });
  useEffect(() => {
    latest.current = { state, keep };
  });

  // Again for each version: one that came while there was unsaved text was passed over.
  useEffect(() => {
    dispatch({ type: 'remote', text });
  }, [text, version]);

  const save = useCallback(async () => {
    const { state: s, keep: may } = latest.current;
    if (!canSave(s) || !may(s.text)) return;
    // Marked under way at once, so leaving the field and the timer can't both send it.
    latest.current = { state: { ...s, sending: s.text }, keep: may };
    dispatch({ type: 'sending' });
    setError(null);
    try {
      await session.saveText(id, s.text, s.saved);
      dispatch({ type: 'saved' });
    } catch (e) {
      if (e instanceof TextConflict) {
        dispatch({ type: 'conflicted', text: e.item.text });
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
    useTheirs: useCallback(() => dispatch({ type: 'useTheirs' }), []),
    keepMine,
    // Not saved, and not about to be without help or a connection.
    failed: state.failed && isDirty(state) ? (error?.message ?? 'Something went wrong.') : null,
  };
}
