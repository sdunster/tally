import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ContactActions } from '@/components/ContactActions';
import type { Palette } from '@/theme/colors';

import type { SharedContactSummary } from '../types';

// One contact added by hand: its name, description and number, with call, text (when
// the number takes messages) and email buttons. `onPress` opens it for editing. `unit` is whose
// it is, where the list has several units'.
export const SharedContactRow = memo(function SharedContactRow({
  contact,
  onPress,
  unit,
  c,
}: {
  contact: SharedContactSummary;
  onPress?: () => void;
  unit?: string;
  c: Palette;
}) {
  const detail = [contact.phone, contact.email, unit].filter(Boolean).join('  ·  ');
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={onPress ? `Edit ${contact.name}` : undefined}
        style={({ pressed }) => [styles.icon, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
      >
        <Ionicons name={contact.statewide ? 'globe-outline' : 'call-outline'} size={18} color={c.accent} />
      </Pressable>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessible={false}
        style={({ pressed }) => [styles.text, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
          {contact.name}
        </Text>
        {contact.description ? (
          <Text style={[styles.description, { color: c.textMuted }]} numberOfLines={3}>
            {contact.description}
          </Text>
        ) : null}
        {detail ? (
          <Text style={[styles.detail, { color: c.textMuted }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </Pressable>
      <ContactActions
        name={contact.name}
        mobile={contact.phone}
        email={contact.email}
        sms={contact.phoneCanSms}
        c={c}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  name: { fontSize: 16, fontWeight: '500' },
  description: { fontSize: 13, marginTop: 1 },
  detail: { fontSize: 13, marginTop: 1 },
});
