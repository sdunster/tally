import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Answers to pick one of, as big buttons side by side, wrapping when they don't fit.
export function Choices<T extends string | boolean>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T | null | undefined;
  onChange: (value: T) => void;
}) {
  const c = usePalette();
  return (
    <View style={styles.choices} accessibilityRole="radiogroup">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={({ pressed }) => [
              styles.choice,
              {
                backgroundColor: on ? c.accent : c.surface,
                borderColor: on ? c.accent : c.border,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Text style={[styles.choiceText, { color: on ? c.accentText : c.text }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SecondaryButton({
  title,
  icon,
  onPress,
  color,
  disabled = false,
}: {
  title: string;
  icon?: IconName;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
}) {
  const c = usePalette();
  const tint = color ?? c.accent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      // Without it the icon's character is part of the label.
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.secondary,
        { borderColor: c.border, backgroundColor: c.surface, opacity: pressed || disabled ? 0.5 : 1 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={20} color={tint} /> : null}
      <Text style={[styles.secondaryText, { color: tint }]}>{title}</Text>
    </Pressable>
  );
}

// Something worth noticing, such as to refuel.
export function Notice({ text }: { text: string }) {
  const c = usePalette();
  return (
    <View
      style={[styles.notice, { borderColor: c.caution, backgroundColor: c.surface }]}
      accessibilityLiveRegion="polite"
    >
      <Ionicons name="warning" size={22} color={c.caution} />
      <Text style={[styles.noticeText, { color: c.text }]}>{text}</Text>
    </View>
  );
}

// A whole screen that is loading, or has only something to say.
export function FullMessage({ text, children }: { text?: string | null; children?: ReactNode }) {
  const c = usePalette();
  return (
    <View style={[styles.full, { backgroundColor: c.background }]}>
      {text ? <Text style={[styles.fullText, { color: c.textMuted }]}>{text}</Text> : null}
      {text || children ? children : <ActivityIndicator color={c.accent} />}
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choice: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  choiceText: { fontSize: 18, fontWeight: '600' },
  secondary: {
    flexDirection: 'row',
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  secondaryText: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  notice: { flexDirection: 'row', gap: 12, borderWidth: 1.5, borderRadius: 14, padding: 14 },
  noticeText: { flex: 1, fontSize: 16 },
  full: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  fullText: { fontSize: 16, textAlign: 'center' },
});
