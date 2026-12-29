import { useEffect, useReducer, useRef, useState } from "react";

import { errorText, isRetryable } from "../../lib/relayErrors";
import { TextConflictError, type MeetingSession } from "./session";
import {
  canSave,
  initialText,
  isDirty,
  MAX_TEXT,
  SAVE_DELAY_MS,
  textReducer,
} from "./textState";

/**
 * A topic's text as it is written: it saves as you type, and what is typed is kept,
 * even off screen, until it has saved. Mount one per topic (`key`).
 */
export function useTopicText(
  session: MeetingSession,
  topicId: string,
  remote: string,
  onSay: (message: string) => void,
  /** Whether text may be sent yet. Read once, so it must not close over state. */
  sendable: (text: string) => boolean = () => true,
) {
  const [state, dispatch] = useReducer(textReducer, null, () =>
    initialText(
      remote,
      session.drafts.get(topicId),
      session.draftBases.get(topicId),
    ),
  );
  /** Whether the last failure may clear by itself. A refusal would only be repeated. */
  const [retry, setRetry] = useState(true);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
    if (isDirty(state)) {
      session.drafts.set(topicId, state.text);
      session.draftBases.set(topicId, state.conflict ? null : state.saved);
    } else {
      session.drafts.delete(topicId);
      session.draftBases.delete(topicId);
    }
  }, [state, session, topicId]);

  useEffect(() => dispatch({ type: "remote", text: remote }), [remote]);

  const [save] = useState(() => async () => {
    const s = latest.current;
    if (!canSave(s) || !sendable(s.text)) return;
    // At once, so leaving the field and the timer can't both send it.
    latest.current = { ...s, sending: s.text };
    dispatch({ type: "sending" });
    try {
      await session.saveText(topicId, s.saved, s.text);
      dispatch({ type: "saved" });
      if (session.drafts.get(topicId) === s.text) {
        session.drafts.delete(topicId);
        session.draftBases.delete(topicId);
      }
    } catch (error) {
      if (error instanceof TextConflictError) {
        dispatch({ type: "conflicted", text: error.latest });
      } else {
        setRetry(isRetryable(error));
        dispatch({ type: "failed" });
        onSay(`The notes haven't saved: ${errorText(error)}`);
      }
    }
  });

  useEffect(() => {
    if (!canSave(state) || (state.failed && !retry)) return;
    // After a failure, wait longer: it is probably the network.
    const timer = setTimeout(
      () => void save(),
      state.failed ? 8 * SAVE_DELAY_MS : SAVE_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [state, retry, save]);

  // Leaving the topic saves what is left.
  useEffect(() => () => void save(), [save]);

  const status = state.conflict
    ? null
    : state.text.length > MAX_TEXT
      ? "Too long to save"
      : state.failed
        ? "Not saved yet"
        : isDirty(state)
          ? "Saving…"
          : "Saved";

  return { state, dispatch, save, status };
}
