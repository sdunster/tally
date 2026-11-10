import { useCallback, useEffect, useReducer, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { GraphQLRequestError } from '@/api/graphql';
import { FormatToolbar } from '@/notes/FormatToolbar';
import { applyFormat, continueList, type FormatAction, type Selection } from '@/notes/markdown';
import type { Palette } from '@/theme/colors';

import { canSave, initialText, isDirty, SAVE_DELAY_MS, textReducer } from '../topicText';
import { MAX_ITEM_TEXT } from '../logic';
import type { AgendaItem, MeetingsApi } from '../types';

type TextInputInstance = ComponentRef<typeof TextInput>;

export type ToolbarHandler = (action: FormatAction) => void;

// The text of one topic, written into the meeting screen (what the topic is about, and what
// was discussed or decided). It saves a moment after typing
// stops and when the field is left, against the topic's version. It never replaces what the
// member has typed: a newer version from the meeting's refresh is ignored while they have
// unsaved text, and if someone else saved first (CONFLICT) the text stays, with SESLogin's
// version taken, until the member chooses to save theirs or take the other.
export function TopicTextEditor({
  itemId,
  text,
  version,
  api,
  onSaved,
  onToolbar,
  c,
}: {
  itemId: string;
  // The topic as the meeting last read it.
  text: string;
  version: number;
  api: MeetingsApi;
  // Called with the topic as SESLogin has it after each save (or conflict).
  onSaved: (item: AgendaItem) => void;
  // Native only: the screen shows the formatting toolbar above the keyboard while a field has
  // focus; this says which field's handler it should call.
  onToolbar: (active: boolean, handler: ToolbarHandler) => void;
  c: Palette;
}) {
  const [state, dispatch] = useReducer(textReducer, undefined, () => initialText(text, version));
  const stateRef = useRef(state);
  const [forcedSelection, setForcedSelection] = useState<Selection | undefined>(undefined);
  const selection = useRef<Selection>({ start: 0, end: 0 });
  const input = useRef<TextInputInstance>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    dispatch({ type: 'remote', text, version });
  }, [text, version]);

  const save = useCallback(async () => {
    const s = stateRef.current;
    if (!canSave(s)) return;
    // Mark it under way at once, so a blur and the timer can't both send it.
    stateRef.current = { ...s, sending: s.text };
    dispatch({ type: 'saveStarted' });
    setError(null);
    try {
      const updated = await api.patchItem(itemId, s.version, { text: s.text });
      dispatch({ type: 'saved', version: updated.version });
      onSaved(updated);
    } catch (e) {
      if (e instanceof GraphQLRequestError && e.code === 'CONFLICT') {
        const latest = await api.getItem(itemId).catch(() => null);
        if (latest) {
          dispatch({ type: 'conflicted', text: latest.text, version: latest.version });
          onSaved(latest);
          return;
        }
        setError('Someone changed or deleted this topic. Your text is still here.');
      } else {
        setError(e instanceof Error ? e.message : 'Couldn’t save the topic');
      }
      dispatch({ type: 'failed' });
    }
  }, [api, itemId, onSaved]);

  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  // Typing, then a pause: save.
  useEffect(() => {
    if (!canSave(state) || state.failed) return;
    const timer = setTimeout(() => saveRef.current(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state]);

  // Closing the card (or leaving the screen) with text not yet saved sends it.
  useEffect(
    () => () => {
      saveRef.current();
    },
    [],
  );

  useEffect(() => {
    if (!forcedSelection) return;
    const timer = setTimeout(() => setForcedSelection(undefined), 50);
    return () => clearTimeout(timer);
  }, [forcedSelection]);

  const apply = useCallback((edit: { text: string; selection: Selection }) => {
    if (edit.text.length > MAX_ITEM_TEXT) return false;
    dispatch({ type: 'edit', text: edit.text });
    selection.current = edit.selection;
    setForcedSelection(edit.selection);
    return true;
  }, []);

  // Return at the end of a list item starts the next one (seen as a newline added to the text,
  // as key events are unreliable on Android).
  const change = (next: string) => {
    const edit = continueList(state.text, next, selection.current);
    if (!edit || !apply(edit)) dispatch({ type: 'edit', text: next });
  };

  const format = useCallback<ToolbarHandler>(
    (action) => {
      apply(applyFormat(action, stateRef.current.text, selection.current));
      // On the web the toolbar sits under the field and pressing it takes the focus.
      if (Platform.OS === 'web') input.current?.focus();
    },
    [apply],
  );

  const status = state.sending !== null ? 'Saving…' : state.failed ? null : isDirty(state) ? null : 'Saved';

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: c.textMuted }]}>Topic</Text>
      <View style={[styles.box, { backgroundColor: c.surfaceAlt, borderColor: c.border }]}>
        <TextInput
          ref={input}
          value={state.text}
          onChangeText={change}
          selection={forcedSelection}
          onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
          onFocus={() => onToolbar(true, format)}
          onBlur={() => {
            onToolbar(false, format);
            saveRef.current();
          }}
          placeholder="What’s this topic about?"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_ITEM_TEXT}
          accessibilityLabel="Topic"
          style={[styles.input, { color: c.text }]}
        />
        {Platform.OS === 'web' ? <FormatToolbar onAction={format} c={c} /> : null}
      </View>
      {state.conflict ? (
        <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]} accessibilityLiveRegion="polite">
          <Text style={{ color: c.text, fontSize: 14 }}>
            Someone else changed this topic’s text while you were typing. Your text is still here.
          </Text>
          <View style={styles.noticeActions}>
            <Pressable onPress={() => dispatch({ type: 'discard' })} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Use theirs</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                // Saving against their version replaces their text with the member's.
                stateRef.current = { ...stateRef.current, conflict: false };
                dispatch({ type: 'keepMine' });
                saveRef.current();
              }}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Save mine</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {state.failed && error ? (
        <Pressable onPress={() => save()} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: c.danger, fontSize: 13 }}>{error} Tap to try again.</Text>
        </Pressable>
      ) : status ? (
        <Text style={[styles.status, { color: c.textMuted }]}>{status}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  label: { fontSize: 13, fontWeight: '500' },
  box: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  input: {
    fontSize: 16,
    lineHeight: 22,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 110,
    textAlignVertical: 'top',
  },
  notice: { gap: 8, padding: 10, borderRadius: 10 },
  noticeActions: { flexDirection: 'row', gap: 20 },
  status: { fontSize: 12 },
});
