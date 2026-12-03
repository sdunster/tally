import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DetailRow, DetailSection } from '@/components/DetailSection';
import { NoteContent } from '@/notes/NoteContent';
import { useNotesContext } from '@/notes/NotesContext';
import type { Note } from '@/notes/types';
import { formatNoteTime } from '@/notes/useNotes';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';

// One note: its title and text (rendered from Markdown), which folder it's in and who added and last edited it.
// It's changed with Edit.
export default function NoteItem() {
  const c = usePalette();
  // `sop`: opened from a unit's SOP settings, which its editor returns to (see EditNote).
  const { id, sop } = useLocalSearchParams<{ id: string; sop?: string }>();
  const { api, locations, version } = useNotesContext();
  const [note, setNote] = useState<Note | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api.note(id).then(
        (found) => {
          if (found) {
            setNote(found);
            setError(null);
          } else {
            setError('This note has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the note'),
      ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const screen = (
    <Stack.Screen
      options={{
        title: 'Note',
        headerRight: () =>
          note ? (
            <Pressable
              onPress={() => router.push({ pathname: '/note', params: { id: note.id, sop } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!note) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={load} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const unit = locations?.find((l) => l.id === note.locationId)?.name;
  const by = (who: string | null) => (who ? ` by ${who}` : '');
  const edited = note.updatedAt > note.createdAt;
  const details = [
    { label: 'Folder', value: note.folder?.name ?? 'None', muted: !note.folder },
    ...(unit ? [{ label: 'Unit', value: unit, muted: false }] : []),
    { label: 'Added', value: `${formatNoteTime(note.createdAt)}${by(note.createdBy)}`, muted: false },
    ...(edited
      ? [{ label: 'Last edited', value: `${formatNoteTime(note.updatedAt)}${by(note.updatedBy)}`, muted: false }]
      : []),
  ];

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <Text style={[styles.title, { color: c.text }]} selectable>
          {note.title}
        </Text>
        <NoteContent content={note.content} />
      </View>
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}

      <DetailSection title="DETAILS" c={c}>
        {details.map((d, i) => (
          <DetailRow
            key={d.label}
            label={d.label}
            value={d.value}
            muted={d.muted}
            last={i === details.length - 1}
            c={c}
          />
        ))}
      </DetailSection>

      <HistoryLink entityType="note" id={note.id} title={note.title} c={c} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden', padding: 14, gap: 10 },
  title: { fontSize: 20, fontWeight: '700' },
});
