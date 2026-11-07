import { StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

import { STATUS_LABEL } from '../logic';
import type { MeetingStatus } from '../types';

// A meeting's status as a small pill: orange while under way, green once finished.
export function StatusChip({ status, c }: { status: MeetingStatus; c: Palette }) {
  const color = status === 'IN_PROGRESS' ? c.accent : status === 'FINISHED' ? c.success : c.textMuted;
  return (
    <View style={[styles.chip, { backgroundColor: c.surfaceAlt }]}>
      <Text style={[styles.text, { color }]}>{STATUS_LABEL[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  text: { fontSize: 12, fontWeight: '600' },
});
