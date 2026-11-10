import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useNotesContext } from '@/notes/NotesContext';
import type { Palette } from '@/theme/colors';

import type { LinkedNote } from '../types';
import { useLinkedNotes } from '../useLinkedNotes';

// The read-only NOTES section of an item's detail screen: the notes it links, by title,
// each opening the note. Nothing here changes the links (that is done in the item's Edit),
// and the section isn't shown when there are none. `noteIds` and `notes` are the item's,
// so a note deleted since is left out.
export function LinkedNotesList({
  noteIds,
  notes,
  locationId,
  c,
}: {
  noteIds: string[];
  notes: LinkedNote[];
  locationId: string;
  c: Palette;
}) {
  const { api } = useNotesContext();
  const linked = useLinkedNotes();
  const { reset, refresh } = linked;
  const hasLinks = noteIds.length > 0;

  useEffect(() => {
    reset(noteIds, notes);
  }, [reset, noteIds, notes]);

  // Back from reading or editing a note: show its latest title, or hide it if it was deleted.
  useFocusEffect(
    useCallback(() => {
      if (!hasLinks) return;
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

  if (linked.notes.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: c.textMuted }]}>NOTES</Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {linked.notes.map((note, i) => (
          <Pressable
            key={note.id}
            onPress={() => router.push({ pathname: '/note-item', params: { id: note.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Note: ${note.title}`}
            accessibilityHint="Opens the note"
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Ionicons name="document-text-outline" size={20} color={c.textMuted} />
            <Text style={[styles.rowTitle, { color: c.text }]} numberOfLines={1}>
              {note.title}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  title: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  rowTitle: { flex: 1, fontSize: 16 },
});
