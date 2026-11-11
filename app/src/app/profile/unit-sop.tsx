import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SopNotePicker } from '@/sopnotes/components/SopNotePicker';
import { findSop, newNoteTitle, PLACES, placeApp, type PlaceInfo } from '@/sopnotes';
import { useSopNotes, useSopNotesContext } from '@/sopnotes/SopNotesContext';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// One unit's standard operating procedures: for each tool, the note that says how the unit
// uses it, shown at the top of that tool. Links are shared by everyone at the unit.
export default function UnitSop() {
  const c = usePalette();
  const { locationId } = useLocalSearchParams<{ locationId: string }>();
  const { units } = useUnits();
  const unitName = units?.find((u) => u.id === locationId)?.name;
  const { notesApi, set } = useSopNotesContext();
  const { notes, status, refresh } = useSopNotes(locationId);
  const [picking, setPicking] = useState<PlaceInfo | null>(null);
  const [busy, setBusy] = useState(false);

  // Runs a change, showing the API's message if it refuses. Returns whether it worked.
  const change = async (place: PlaceInfo, noteId: string | null): Promise<boolean> => {
    setBusy(true);
    try {
      await set(locationId, place.place, noteId);
      return true;
    } catch (e) {
      showError('Couldn’t change the link', e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Profile is a modal over the apps, so reading or writing a note leaves it for the Notes screens.
  // `sop` has the editor come back here once the note is saved.
  const openNote = (noteId: string, edit = false) => {
    setPicking(null);
    router.navigate({
      pathname: edit ? '/(tabs)/(more)/note' : '/(tabs)/(more)/note-item',
      params: { id: noteId, sop: locationId },
    });
  };

  const choose = async (place: PlaceInfo, noteId: string) => {
    if (await change(place, noteId)) setPicking(null);
  };

  const remove = async (place: PlaceInfo) => {
    if (await change(place, null)) setPicking(null);
  };

  // The note is made now, so it is in Notes straight away and can be written in.
  const startNote = async (place: PlaceInfo) => {
    setBusy(true);
    try {
      const note = await notesApi.createNote(locationId, {
        title: newNoteTitle(place.place, unitName),
        content: '',
        folderId: null,
      });
      await set(locationId, place.place, note.id);
      openNote(note.id, true);
    } catch (e) {
      showError('Couldn’t add the note', e);
    } finally {
      setBusy(false);
    }
  };

  const picked = picking ? findSop(notes, picking.place) : null;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen options={{ title: unitName ?? 'Unit Settings' }} />
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>STANDARD OPERATING PROCEDURES</Text>
        {status === 'unavailable' ? (
          <View style={[styles.group, styles.unavailable, { backgroundColor: c.surface }]}>
            <Text style={[styles.unavailableText, { color: c.textMuted }]}>
              Standard operating procedures aren’t available yet. The server may need updating, or you may be offline.
            </Text>
            <Pressable onPress={() => void refresh()} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {PLACES.map((place, i) => {
              const sop = findSop(notes, place.place);
              const app = placeApp(place.place);
              return (
                <Pressable
                  key={place.place}
                  onPress={() => setPicking(place)}
                  disabled={status === 'loading'}
                  accessibilityRole="button"
                  accessibilityLabel={`${place.label}, ${sop ? sop.note.title : 'no note linked'}`}
                  style={({ pressed }) => [
                    styles.row,
                    i < PLACES.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  {app ? <Ionicons name={app.icon} size={18} color={app.color} /> : null}
                  {/* The note's title goes under the place, where it has the row's width. */}
                  <View style={styles.rowText}>
                    <Text style={[styles.rowLabel, { color: c.text }]} numberOfLines={1}>
                      {place.label}
                    </Text>
                    {status === 'loading' ? null : (
                      <Text style={[styles.rowValue, { color: c.textMuted }]} numberOfLines={2}>
                        {sop ? sop.note.title : 'None'}
                      </Text>
                    )}
                  </View>
                  {status === 'loading' ? <ActivityIndicator size="small" color={c.textMuted} /> : null}
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </Pressable>
              );
            })}
          </View>
        )}
        <Text style={[styles.footnote, { color: c.textMuted }]}>
          Link a note to show it at the top of a tool, so members can read how your unit uses it.
        </Text>
      </View>

      {picking && locationId ? (
        <SopNotePicker
          api={notesApi}
          locationId={locationId}
          label={picking.label}
          current={picked}
          busy={busy}
          onChoose={(noteId) => void choose(picking, noteId)}
          onNew={() => void startNote(picking)}
          onOpen={() => picked && openNote(picked.noteId)}
          onRemove={() => void remove(picking)}
          onClose={() => setPicking(null)}
          c={c}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, paddingHorizontal: 16 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 11 },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { fontSize: 16 },
  rowValue: { fontSize: 14 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
  unavailable: { padding: 16, gap: 12, alignItems: 'flex-start' },
  unavailableText: { fontSize: 15 },
});
