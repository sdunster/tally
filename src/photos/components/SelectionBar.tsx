import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Palette } from '@/theme/colors';

// The bar's height above the home indicator, for leaving room behind it.
export const SELECTION_BAR_HEIGHT = 64;

export type SelectionAction = {
  key: string;
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  run: () => void;
  destructive?: boolean;
};

// Takes the tab bar's place in selection mode where there's no native toolbar: the actions
// for the selected photos, or what they're doing while one runs.
export function SelectionBar({
  actions,
  disabled,
  busy,
  c,
}: {
  actions: SelectionAction[];
  disabled: boolean;
  busy: string | null;
  c: Palette;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.bar, { paddingBottom: insets.bottom, backgroundColor: c.surface, borderColor: c.border }]}
      accessibilityRole="toolbar"
    >
      {busy ? (
        <View style={styles.action} accessibilityLiveRegion="polite">
          <ActivityIndicator color={c.accent} />
          <Text style={[styles.label, { color: c.textMuted }]}>{busy}</Text>
        </View>
      ) : (
        actions.map((action) => {
          const color = disabled ? c.textMuted : action.destructive ? c.danger : c.accent;
          return (
            <Pressable
              key={action.key}
              onPress={action.run}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityState={{ disabled }}
              style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Ionicons name={action.icon} size={24} color={color} />
              <Text style={[styles.label, { color }]}>{action.label}</Text>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  action: { flex: 1, height: SELECTION_BAR_HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 12, fontWeight: '500' },
});
