import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

// A titled card on a details screen, such as a unit's or a member's.
export function DetailSection({ title, children, c }: { title: string; children: ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

// A labelled value in a DetailSection, with optional action buttons on the right.
export function DetailRow({
  label,
  value,
  last,
  muted = false,
  children,
  c,
}: {
  label: string;
  value: string;
  last: boolean;
  muted?: boolean;
  children?: ReactNode;
  c: Palette;
}) {
  return (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: c.textMuted }]}>{label}</Text>
        <Text style={[styles.rowValue, { color: muted ? c.textMuted : c.text }]} selectable>
          {value}
        </Text>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '600', paddingHorizontal: 16 },
  card: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  rowLabel: { fontSize: 13 },
  rowValue: { fontSize: 16, marginTop: 1 },
  actions: { flexDirection: 'row', gap: 10 },
});
