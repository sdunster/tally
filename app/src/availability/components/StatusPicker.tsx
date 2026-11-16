import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

import { STATUS_LABELS, STATUSES } from '../logic';
import type { AvailabilityStatus } from '../types';

type Style = { icon: ComponentProps<typeof Ionicons>['name']; color: keyof Palette };

export const STATUS_STYLES: Record<AvailabilityStatus, Style> = {
  AVAILABLE: { icon: 'checkmark', color: 'success' },
  IF_NEEDED: { icon: 'help', color: 'warning' },
  UNAVAILABLE: { icon: 'close', color: 'danger' },
};

type Props = {
  // What the buttons are for, read out before each one's own label: "Day", "Night".
  label: string;
  value: AvailabilityStatus | null;
  // Null when the chosen answer is tapped again, taking it back.
  onChange: (value: AvailabilityStatus | null) => void;
  // Round icon buttons, or wider ones with their labels.
  labelled?: boolean;
  c: Palette;
};

// Three buttons to answer part of a day: available, if needed or unavailable.
export function StatusPicker({ label, value, onChange, labelled = false, c }: Props) {
  return (
    <View style={[styles.row, labelled && styles.labelledRow]}>
      {STATUSES.map((status) => {
        const selected = status === value;
        const { icon, color } = STATUS_STYLES[status];
        return (
          <Pressable
            key={status}
            onPress={() => onChange(selected ? null : status)}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${STATUS_LABELS[status]}`}
            accessibilityState={{ selected }}
            hitSlop={labelled ? 0 : 4}
            style={({ pressed }) => [
              labelled ? styles.wide : styles.round,
              { backgroundColor: selected ? c[color] : c.surfaceAlt, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Ionicons name={icon} size={labelled ? 16 : 18} color={selected ? c.accentText : c.textMuted} />
            {labelled ? (
              <Text style={[styles.text, { color: selected ? c.accentText : c.text }]} numberOfLines={1}>
                {STATUS_LABELS[status]}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  labelledRow: { gap: 6 },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  wide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  text: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
});
