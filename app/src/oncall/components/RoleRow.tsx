import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { ContactActions } from '@/components/ContactActions';
import type { ContactRow } from '@/contacts/db';
import { displayName } from '@/contacts/types';
import type { Palette } from '@/theme/colors';

import { personName, type OnCallRole } from '../types';

// One on-call role in a list: its name and who is primary, with call and text buttons
// for them. Tapping it opens the role.
export const RoleRow = memo(function RoleRow({
  role,
  contact,
  c,
}: {
  role: OnCallRole;
  // The primary's contact, when they're in the contacts database.
  contact: ContactRow | undefined;
  c: Palette;
}) {
  // The contacts database (SESLogin's directory) has the preferred name; the person record only has the one they signed up with.
  const name = role.primary ? (contact ? displayName(contact) : personName(role.primary)) : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/oncall-item', params: { id: role.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${role.name}, ${name ?? 'nobody is on call'}`}
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      {name ? (
        <Avatar name={name} size={36} />
      ) : (
        <View style={[styles.nobody, { backgroundColor: c.surfaceAlt }]}>
          <Ionicons name="person-outline" size={18} color={c.textMuted} />
        </View>
      )}
      <View style={styles.text}>
        <Text style={[styles.role, { color: c.text }]} numberOfLines={1}>
          {role.name}
        </Text>
        <Text style={[styles.person, { color: c.textMuted }]} numberOfLines={1}>
          {name ?? 'Nobody is on call'}
        </Text>
      </View>
      {name ? <ContactActions name={name} mobile={contact?.mobile} email={null} c={c} /> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  nobody: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  role: { fontSize: 16, fontWeight: '600' },
  person: { fontSize: 13, marginTop: 2 },
});
