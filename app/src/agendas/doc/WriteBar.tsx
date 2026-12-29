import { Ionicons } from '@expo/vector-icons';
import type { FormatAction } from '@tally/core/markdown';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FormatToolbar, TOOLBAR_HEIGHT } from '@/notes/FormatToolbar';
import type { Palette } from '@/theme/colors';

function Button({
  icon,
  label,
  color,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.5 : 1 }]}
    >
      <Ionicons name={icon} size={23} color={color} />
    </Pressable>
  );
}

// Above the keyboard while an item is being written: put something on it, say whose it is,
// a new line in it, then the formatting buttons, and a way out.
export function WriteBar({
  onAttach,
  onPerson,
  onNewLine,
  onFormat,
  onDone,
  c,
}: {
  onAttach: () => void;
  onPerson: () => void;
  onNewLine: () => void;
  onFormat: (action: FormatAction) => void;
  onDone: () => void;
  c: Palette;
}) {
  const edge = { borderColor: c.border, backgroundColor: c.surface };
  return (
    <View style={styles.bar}>
      <View style={[styles.group, edge]}>
        <Button icon="attach" label="Attach" color={c.accent} onPress={onAttach} />
        <Button icon="person-add-outline" label="Whose item it is" color={c.accent} onPress={onPerson} />
        <Button icon="return-down-back" label="New line" color={c.text} onPress={onNewLine} />
        <View style={[styles.divider, { backgroundColor: c.border }]} />
      </View>
      <View style={styles.formats}>
        <FormatToolbar onAction={onFormat} c={c} />
      </View>
      <View style={[styles.group, edge]}>
        <View style={[styles.divider, { backgroundColor: c.border }]} />
        <Button icon="checkmark" label="Done" color={c.accent} onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row' },
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    height: TOOLBAR_HEIGHT,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  formats: { flex: 1 },
  button: { width: 44, height: TOOLBAR_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  divider: { width: StyleSheet.hairlineWidth, height: 24 },
});
