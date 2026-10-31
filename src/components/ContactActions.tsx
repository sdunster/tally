import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import type { Palette } from '@/theme/colors';

export async function openUrl(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Not available', 'This device can’t open that link.');
  }
}

// A phone number as something tel: and sms: links accept.
export function dialable(phone: string | null | undefined): string | null {
  return phone?.replace(/[^\d+]/g, '') || null;
}

export function ActionButton({
  icon,
  label,
  onPress,
  c,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  c: Palette;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [styles.action, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={18} color={c.accent} />
    </Pressable>
  );
}

// Call, text and email buttons for whichever of them we have details for. `sms: false`
// leaves out the text button, for a number that can't take messages.
export function ContactActions({
  name,
  mobile,
  email,
  sms = true,
  c,
}: {
  name: string;
  mobile: string | null | undefined;
  email: string | null | undefined;
  sms?: boolean;
  c: Palette;
}) {
  const tel = dialable(mobile);
  if (!tel && !email) return null;
  return (
    <View style={styles.row}>
      {tel ? (
        <>
          <ActionButton icon="call" label={`Call ${name}`} onPress={() => openUrl(`tel:${tel}`)} c={c} />
          {sms ? (
            <ActionButton icon="chatbubble" label={`Message ${name}`} onPress={() => openUrl(`sms:${tel}`)} c={c} />
          ) : null}
        </>
      ) : null}
      {email ? (
        <ActionButton icon="mail" label={`Email ${name}`} onPress={() => openUrl(`mailto:${email}`)} c={c} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  action: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
