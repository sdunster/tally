import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';

import { preview } from '../logic';
import { useSopNote } from '../SopNotesContext';
import type { SopPlace } from '../types';

// The unit's SOP note for a place, as a compact card that opens the note. Renders nothing
// when no note is linked (or none can be loaded), so a screen can place it unconditionally.
export function SopNoteBanner({
  locationId,
  place,
  style,
}: {
  locationId: string | null | undefined;
  place: SopPlace;
  style?: object;
}) {
  const c = usePalette();
  const sop = useSopNote(locationId, place);
  if (!sop) return null;
  const { title, content } = sop.note;
  const { line, more } = preview(content);

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note-item', params: { id: sop.noteId } })}
      accessibilityRole="button"
      accessibilityLabel={`Unit SOP: ${title}.${more ? ' Tap to read more.' : ''}`}
      style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }, style]}
    >
      <Ionicons name="information-circle" size={22} color={c.accent} style={styles.icon} />
      <View style={styles.body}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {title}
        </Text>
        {line ? (
          <Text style={[styles.preview, { color: c.textMuted }]} numberOfLines={2}>
            {line}
          </Text>
        ) : null}
        {more ? <Text style={[styles.cue, { color: c.accent }]}>Tap to read more</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  icon: { alignSelf: 'flex-start' },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  preview: { fontSize: 14 },
  cue: { fontSize: 12, fontWeight: '600', marginTop: 2 },
});
