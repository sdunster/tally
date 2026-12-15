import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useOffline } from '@/offline/OfflineContext';
import type { Palette } from '@/theme/colors';

import type { HistoryEntityType } from '../types';

// A row at the foot of a record's screen that opens its history: who changed what, and
// when. `title`, the record's name, heads the history screen. `inSheet` is for a record
// edited in a modal, which the history opens over as another one. Hidden without a
// connection.
export function HistoryLink({
  entityType,
  id,
  title,
  inSheet = false,
  c,
}: {
  entityType: HistoryEntityType;
  id: string;
  title?: string;
  inSheet?: boolean;
  c: Palette;
}) {
  // History isn't kept offline.
  if (!useOffline().online) return null;
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <Pressable
        onPress={() =>
          router.push({
            pathname: '/history',
            params: { type: entityType, id, title, ...(inSheet ? { sheet: '1' } : {}) },
          })
        }
        accessibilityRole="button"
        accessibilityHint="Shows who changed it, and what they changed"
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Ionicons name="time-outline" size={20} color={c.textMuted} />
        <Text style={[styles.label, { color: c.text }]}>History</Text>
        <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 13 },
  label: { flex: 1, fontSize: 16 },
});
