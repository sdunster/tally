import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAgendas } from '@/agendas/AgendasContext';
import { minutesNoteTitle, sharePayload } from '@/agendas/share';
import type { MeetingMinutes } from '@/agendas/types';
import { useNotesApi } from '@/agendas/useNotesApi';
import { NoteContent } from '@/notes/NoteContent';
import { useNotesContext } from '@/notes/NotesContext';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

// A meeting's minutes, written by SESLogin from the agenda: shown as Markdown, with Share, Copy and
// Save as note. They are read here and only here, because writing them reads every link.
export default function MeetingMinutesScreen() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, version } = useAgendas();
  const notesApi = useNotesApi();
  const notes = useNotesContext();
  const [data, setData] = useState<MeetingMinutes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    () =>
      api.minutes(id).then(
        (found) => {
          if (found) {
            setData(found);
            setError(null);
          } else {
            setData(null);
            setError('This meeting has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the minutes'),
      ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const share = async () => {
    if (!data) return;
    try {
      await Share.share(sharePayload(data.title, data.minutes));
    } catch (e) {
      showError('Couldn’t share the minutes', e);
    }
  };

  const copy = async () => {
    if (!data) return;
    try {
      await Clipboard.setStringAsync(data.minutes);
      setCopied(true);
    } catch (e) {
      showError('Couldn’t copy the minutes', e);
    }
  };

  // Makes a note at the meeting's own unit (Notes may be showing another), outside any folder.
  const saveAsNote = async () => {
    if (!data || saving) return;
    setSaving(true);
    try {
      const note = await notesApi.createNote(data.locationId, {
        title: minutesNoteTitle(data.title, data.startsAt),
        content: data.minutes,
        folderId: null,
      });
      notes.changed();
      const open = () => router.push({ pathname: '/note-item', params: { id: note.id } });
      if (Platform.OS === 'web') {
        open();
      } else {
        Alert.alert('Saved as a note', `“${note.title}” is in the unit’s Notes.`, [
          { text: 'Done', style: 'cancel' },
          { text: 'Open note', onPress: open },
        ]);
      }
    } catch (e) {
      showError('Couldn’t save the note', e);
    } finally {
      setSaving(false);
    }
  };

  const screen = (
    <Stack.Screen
      options={{
        title: 'Minutes',
        headerRight: () =>
          data ? (
            <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share minutes" hitSlop={8}>
              <Ionicons name="share-outline" size={24} color={c.accent} />
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!data) {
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

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {screen}
      <ScrollView
        // Starts below the (see-through) stack header instead of running under it.
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        {data.status === 'IN_PROGRESS' ? (
          <Text style={[styles.note, { color: c.textMuted }]}>
            The meeting is still under way, so these are the minutes so far.
          </Text>
        ) : null}
        {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          <NoteContent content={data.minutes} />
        </View>
      </ScrollView>
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
        <Pressable
          onPress={share}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: c.accent, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.buttonText, { color: c.accentText }]}>Share</Text>
        </Pressable>
        <Pressable
          onPress={copy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.buttonText, { color: c.accent }]}>{copied ? 'Copied' : 'Copy'}</Text>
        </Pressable>
        <Pressable
          onPress={saveAsNote}
          disabled={saving}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: c.surface, opacity: saving ? 0.5 : pressed ? 0.7 : 1 },
          ]}
        >
          {saving ? (
            <ActivityIndicator color={c.accent} />
          ) : (
            <Text style={[styles.buttonText, { color: c.accent }]}>Save as note</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { padding: 16, gap: 12, paddingBottom: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  note: { fontSize: 14 },
  card: { borderRadius: 12, padding: 16 },
  bar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
});
