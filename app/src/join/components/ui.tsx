import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// The filled button the onboarding screens end in.
export function PrimaryButton({
  title,
  onPress,
  busy = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  const c = usePalette();
  const off = busy || disabled;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [styles.button, { backgroundColor: c.accent, opacity: pressed || off ? 0.6 : 1 }]}
    >
      {busy ? (
        <ActivityIndicator color={c.accentText} />
      ) : (
        <Text style={[styles.buttonText, { color: c.accentText }]}>{title}</Text>
      )}
    </Pressable>
  );
}

// A tappable row with an icon, a title, an optional explanation and a chevron.
export function ChoiceRow({
  icon,
  title,
  subtitle,
  badge,
  onPress,
  last = false,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  badge?: string;
  onPress: () => void;
  last?: boolean;
}) {
  const c = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      style={({ pressed }) => [
        styles.choice,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons name={icon} size={24} color={c.accent} />
      <View style={styles.choiceText}>
        <Text style={[styles.choiceTitle, { color: c.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.choiceSubtitle, { color: c.textMuted }]}>{subtitle}</Text> : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.danger }]}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonText: { fontSize: 17, fontWeight: '600' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 16 },
  choiceText: { flex: 1, gap: 2 },
  choiceTitle: { fontSize: 17, fontWeight: '600' },
  choiceSubtitle: { fontSize: 14 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
