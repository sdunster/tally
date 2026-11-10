import { StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

import { statusLabel, type EquipmentStatus } from './types';

export function statusColor(status: EquipmentStatus, c: Palette): string {
  switch (status) {
    case 'IN_SERVICE':
      return c.success;
    case 'HAS_ISSUE':
      return c.caution;
    case 'OUT_OF_SERVICE':
      return c.danger;
    case 'MISSING':
      return c.warning;
    case 'BORROWED':
      return c.info;
    default:
      return c.textMuted;
  }
}

// A small coloured pill naming a status.
export function StatusBadge({ status, c, large }: { status: EquipmentStatus; c: Palette; large?: boolean }) {
  const color = statusColor(status, c);
  return (
    <View style={[styles.badge, large && styles.large, { borderColor: color }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.text, large && styles.largeText, { color }]}>{statusLabel(status)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
  },
  large: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  text: { fontSize: 12, fontWeight: '600' },
  largeText: { fontSize: 15 },
});
