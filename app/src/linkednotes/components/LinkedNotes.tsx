import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useNotesContext } from '@/notes/NotesContext';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';

import { MAX_LINKED_NOTES } from '../logic';
import type { LinkedNotesState } from '../useLinkedNotes';
import { NotePicker } from './NotePicker';

// The NOTES part of an edit form: the notes linked from the item (tap one to read it, × to
// unlink it), and buttons to link existing notes of the item's unit or start a new one.
// `title` is the item's title so far, which a new note starts with. `documentCount` is how
// many documents the item links: the two share the limit.
export function LinkedNotes({
  linked,
  locationId,
  title,
  documentCount = 0,
  c,
}: {
  linked: LinkedNotesState;
  locationId: string | null;
  title: string;
  documentCount?: number;
  c: Palette;
}) {
  const { api, changed } = useNotesContext();
  const [picking, setPicking] = useState(false);
  const [creating, setCreating] = useState(false);
  const { notes, noteIds, refresh } = linked;
  const remaining = Math.max(0, linked.remaining - documentCount);
  const hasLinks = noteIds.length > 0;
  // Links to notes deleted since count towards the limit, though they aren't shown.
  const count = MAX_LINKED_NOTES - linked.remaining;

  // Back from reading or editing a note: show its latest title, or hide it if it was deleted.
  useFocusEffect(
    useCallback(() => {
      if (!locationId || !hasLinks) return;
      let cancelled = false;
      api.notes(locationId, null).then(
        (list) => !cancelled && refresh(list),
        () => {
          // The titles shown stay as they were.
        },
      );
      return () => {
        cancelled = true;
      };
    }, [api, locationId, hasLinks, refresh]),
  );

  const unlink = (id: string, noteTitle: string) =>
    confirm(`Unlink “${noteTitle}”?`, 'The note stays in Notes. It’s only taken off this item.', 'Unlink', () =>
      linked.remove(id),
    );

  // The note is made now, so it is in Notes straight away and can be written; the link is
  // saved with the item, like the rest of the form. If the form is then discarded, the note
  // stays in Notes, unlinked. That is accepted: it may already have been written in.
  const startNote = async () => {
    if (!locationId || !title.trim() || creating) return;
    setCreating(true);
    try {
      const note = await api.createNote(locationId, { title: title.trim(), content: '', folderId: null });
      linked.add([{ id: note.id, title: note.title }]);
      changed();
      router.push({ pathname: '/note', params: { id: note.id } });
    } catch (e) {
      showError('Couldn’t add the note', e);
    } finally {
      setCreating(false);
    }
  };

  const canAdd = remaining > 0 && !!locationId;
  const canStart = canAdd && title.trim().length > 0 && !creating;

  return (
    <>
      {notes.map((note, i) => (
        <View
          key={note.id}
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}
        >
          <Pressable
            onPress={() => router.push({ pathname: '/note-item', params: { id: note.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Note: ${note.title}`}
            accessibilityHint="Opens the note"
            style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="document-text-outline" size={20} color={c.textMuted} />
            <Text style={[styles.rowTitle, { color: c.text }]} numberOfLines={1}>
              {note.title}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </Pressable>
          <Pressable
            onPress={() => unlink(note.id, note.title)}
            accessibilityRole="button"
            accessibilityLabel={`Unlink ${note.title}`}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={22} color={c.textMuted} />
          </Pressable>
        </View>
      ))}
      {canAdd
        ? [
            { key: 'link', icon: 'link' as const, label: 'Link note', enabled: true, onPress: () => setPicking(true) },
            {
              key: 'new',
              icon: 'add-circle' as const,
              label: 'New note',
              enabled: canStart,
              onPress: startNote,
            },
          ].map((action, i) => (
            <Pressable
              key={action.key}
              onPress={action.onPress}
              disabled={!action.enabled}
              accessibilityRole="button"
              accessibilityState={{ disabled: !action.enabled }}
              style={({ pressed }) => [
                styles.action,
                (notes.length > 0 || i > 0) && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              {action.key === 'new' && creating ? (
                <ActivityIndicator size="small" color={c.accent} />
              ) : (
                <Ionicons name={action.icon} size={16} color={action.enabled ? c.accent : c.textMuted} />
              )}
              <Text style={{ color: action.enabled ? c.accent : c.textMuted, fontSize: 15, fontWeight: '600' }}>
                {action.label}
              </Text>
            </Pressable>
          ))
        : null}
      <Text style={[styles.hint, { color: c.textMuted }]}>
        {notes.length === 0
          ? `Optional. Link up to ${MAX_LINKED_NOTES} of the unit’s notes. New note starts one with this title, once it has one.`
          : remaining === 0
            ? documentCount > 0
              ? `${count} notes and ${documentCount} documents, the most there can be together.`
              : `${count} of ${MAX_LINKED_NOTES}, the most there can be. Unlinking keeps the note in Notes.`
            : `${count} of ${MAX_LINKED_NOTES}. Everyone at the unit can read them. Unlinking keeps the note in Notes.`}
      </Text>
      {locationId && picking ? (
        <NotePicker
          visible
          api={api}
          locationId={locationId}
          max={remaining}
          linkedIds={noteIds}
          onPick={linked.add}
          onClose={() => setPicking(false)}
          c={c}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowTitle: { flex: 1, fontSize: 16 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 12 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingVertical: 12 },
});
