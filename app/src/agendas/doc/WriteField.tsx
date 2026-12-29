import { applyFormat, continueList, type FormatAction, type Selection } from '@tally/core/markdown';
import { useEffect, useImperativeHandle, useRef, useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import type { Palette } from '@/theme/colors';

import { MAX_ITEM_TEXT } from '../logic';

// What the bar above the keyboard does to the item being written.
export type Editor = { format: (action: FormatAction) => void; newLine: () => void; focus: () => void };

// The text of an item while it is being written. Return goes on to the next item; a new line
// in this one comes from the bar.
export function WriteField({
  text,
  onText,
  onReturn,
  onEmptyBackspace,
  onFocus,
  onBlur,
  editor,
  placeholder,
  c,
}: {
  text: string;
  onText: (text: string) => void;
  onReturn: () => void;
  onEmptyBackspace: () => void;
  onFocus: () => void;
  onBlur: () => void;
  // Null for one only waiting for the next field to take the keyboard.
  editor: Ref<Editor> | null;
  placeholder: string;
  c: Palette;
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const selection = useRef<Selection>({ start: text.length, end: text.length });
  // Set only for a moment after an edit made here: a permanently controlled selection is buggy
  // on React Native (as in the note editor).
  const [forced, setForced] = useState<Selection | undefined>();

  useEffect(() => {
    if (!forced) return;
    const timer = setTimeout(() => setForced(undefined), 50);
    return () => clearTimeout(timer);
  }, [forced]);

  const apply = (edit: { text: string; selection: Selection }) => {
    if (edit.text.length > MAX_ITEM_TEXT) return;
    onText(edit.text);
    selection.current = edit.selection;
    setForced(edit.selection);
  };

  useImperativeHandle(editor, () => ({
    format: (action) => apply(applyFormat(action, text, selection.current)),
    newLine: () => {
      const { start, end } = selection.current;
      const next = `${text.slice(0, start)}\n${text.slice(end)}`;
      // At the end of a list item, the next one.
      const list = start === end ? continueList(text, next, selection.current) : null;
      apply(list ?? { text: next, selection: { start: start + 1, end: start + 1 } });
    },
    focus: () => input.current?.focus(),
  }));

  return (
    <TextInput
      ref={input}
      value={text}
      onChangeText={onText}
      selection={forced}
      onSelectionChange={(e) => {
        selection.current = e.nativeEvent.selection;
      }}
      onSubmitEditing={onReturn}
      submitBehavior="submit"
      onKeyPress={(e) => {
        if (e.nativeEvent.key === 'Backspace' && text === '') onEmptyBackspace();
      }}
      onFocus={onFocus}
      onBlur={onBlur}
      autoFocus
      multiline
      scrollEnabled={false}
      maxLength={MAX_ITEM_TEXT}
      placeholder={placeholder}
      placeholderTextColor={c.textMuted}
      accessibilityLabel="Agenda item"
      accessibilityHint="Return adds the next item"
      style={[styles.input, { color: c.text }]}
    />
  );
}

const styles = StyleSheet.create({
  // As NoteContent shows a paragraph, so the text stays where it is when tapped.
  input: { fontSize: 16, lineHeight: 22, padding: 0, paddingTop: 0, paddingBottom: 0, textAlignVertical: 'top' },
});
