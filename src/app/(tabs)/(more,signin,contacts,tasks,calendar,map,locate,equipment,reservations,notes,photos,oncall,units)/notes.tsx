import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useNotesContext } from '@/notes/NotesContext';
import { toPlainText } from '@/notes/markdown';
import type { Note } from '@/notes/types';
import { formatEdited, titleMatches, useNotes } from '@/notes/useNotes';
import { SopNoteBanner } from '@/sopnotes';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

// The first non-blank line of a note without its Markdown, as a preview under its title.
function preview(content: string): string | null {
  return (
    toPlainText(content)
      .split('\n')
      .find((line) => line.trim())
      ?.trim() ?? null
  );
}

function NoteRow({ note, showFolder, c }: { note: Note; showFolder: boolean; c: Palette }) {
  const snippet = useMemo(() => preview(note.content), [note.content]);
  const meta = [formatEdited(note.updatedAt), showFolder && note.folder ? note.folder.name : null].filter(Boolean);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note-item', params: { id: note.id } })}
      accessibilityRole="button"
      accessibilityLabel={`Open ${note.title}`}
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
        {note.title}
      </Text>
      {snippet ? (
        <Text style={[styles.snippet, { color: c.textMuted }]} numberOfLines={1}>
          {snippet}
        </Text>
      ) : null}
      <Text style={[styles.meta, { color: c.textMuted }]}>{meta.join('  ·  ')}</Text>
    </Pressable>
  );
}

export default function Notes() {
  const c = usePalette();
  const { location, folder, locations, error: contextError, reload } = useNotesContext();
  const { notes, error, refreshing, refresh } = useNotes();
  const [search, setSearch] = useState('');
  const shown = notes?.filter((n) => titleMatches(n.title, search)) ?? [];

  const header = (
    <Stack.Screen
      options={{
        title: 'Notes',
        headerRight: () =>
          location ? (
            <Pressable
              onPress={() => router.push('/note')}
              accessibilityRole="button"
              accessibilityLabel="New note"
              hitSlop={8}
            >
              <Ionicons name="add" size={28} color={c.accent} />
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {contextError ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{contextError}</Text>
            <Pressable onPress={reload} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : locations && locations.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>You don’t have access to any units in SESLogin.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={shown}
      keyExtractor={(n) => n.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          <Pressable
            onPress={() => router.push('/note-select')}
            accessibilityRole="button"
            accessibilityLabel={`Showing ${folder?.name ?? 'all notes'} at ${location.name}. Change`}
            style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="people" size={18} color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
                {location.name}
              </Text>
              <Text style={[styles.pickerSub, { color: c.textMuted }]} numberOfLines={1}>
                {folder ? folder.name : 'All notes'}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={18} color={c.textMuted} />
          </Pressable>
          <SopNoteBanner locationId={location.id} place="NOTES" />
          <View style={[styles.search, { backgroundColor: c.surface }]}>
            <Ionicons name="search" size={18} color={c.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search titles"
              placeholderTextColor={c.textMuted}
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="Search note titles"
              style={[styles.searchInput, { color: c.text }]}
            />
          </View>
        </View>
      }
      ListEmptyComponent={
        notes === null && !error ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : (
          <Text style={[styles.empty, { color: error ? c.danger : c.textMuted }]}>
            {error ??
              (search.trim()
                ? `No notes with “${search.trim()}” in the title.`
                : folder
                  ? 'No notes in this folder yet. Add one with +.'
                  : 'No notes yet. Add one with +.')}
          </Text>
        )
      }
      renderItem={({ item }) => <NoteRow note={item} showFolder={!folder} c={c} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8 },
  header: { gap: 12, marginBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { fontSize: 16, fontWeight: '600' },
  pickerSub: { fontSize: 13 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  row: { borderRadius: 12, padding: 12, gap: 2 },
  title: { fontSize: 16, fontWeight: '500' },
  snippet: { fontSize: 14 },
  meta: { fontSize: 13, marginTop: 2 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
});
