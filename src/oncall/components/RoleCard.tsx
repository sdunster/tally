import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { ContactActions } from '@/components/ContactActions';
import type { ContactRow } from '@/contacts/db';
import { displayName } from '@/contacts/types';
import type { Palette } from '@/theme/colors';

import { formatSince } from '../OnCallContext';
import { personName, type OnCallPerson, type OnCallRole } from '../types';

function PersonRow({
  person,
  label,
  contact,
  c,
}: {
  person: OnCallPerson;
  label: string;
  contact: ContactRow | undefined;
  c: Palette;
}) {
  // The contacts database has the preferred name; SESLogin only has the legal one.
  const name = contact ? displayName(contact) : personName(person);
  return (
    <View style={styles.person}>
      <Avatar name={name} size={36} />
      <View style={styles.personText}>
        <Text style={[styles.personName, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.personLabel, { color: c.textMuted }]} numberOfLines={1}>
          {[label, contact?.unit].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <ContactActions name={name} mobile={contact?.mobile} email={contact?.email} c={c} />
    </View>
  );
}

// One on-call role: its name and phone, who is primary and anyone else in it, with
// buttons to call, text or email each of them. `onPress` makes the name tappable.
export const RoleCard = memo(function RoleCard({
  role,
  contacts,
  onPress,
  showDescription = false,
  c,
}: {
  role: OnCallRole;
  contacts: Map<string, ContactRow>;
  onPress?: () => void;
  showDescription?: boolean;
  c: Palette;
}) {
  const meta = [role.phone, role.membersChangedAt ? formatSince(role.membersChangedAt) : null].filter(Boolean);
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={styles.header}>
        <Pressable
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : undefined}
          accessibilityLabel={onPress ? `Open ${role.name}` : undefined}
          style={({ pressed }) => [styles.headerText, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
            {role.name}
          </Text>
          {meta.length ? (
            <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={1}>
              {meta.join('  ·  ')}
            </Text>
          ) : null}
        </Pressable>
        {role.phone ? <ContactActions name={role.name} mobile={role.phone} email={null} c={c} /> : null}
        {onPress ? (
          <Pressable onPress={onPress} accessible={false} hitSlop={8}>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {showDescription && role.description ? (
        <Text style={[styles.description, { color: c.text }]}>{role.description}</Text>
      ) : null}
      {role.primary ? (
        <>
          <View style={[styles.sep, { backgroundColor: c.border }]} />
          <PersonRow person={role.primary} label="Primary" contact={contacts.get(role.primary.id)} c={c} />
          {role.secondaries.map((p) => (
            <View key={p.id}>
              <View style={[styles.sep, { backgroundColor: c.border }]} />
              <PersonRow person={p} label="Secondary" contact={contacts.get(p.id)} c={c} />
            </View>
          ))}
        </>
      ) : (
        <Text style={[styles.nobody, { color: c.textMuted }]}>Nobody is on call.</Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: 12, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  headerText: { flex: 1 },
  name: { fontSize: 17, fontWeight: '600' },
  meta: { fontSize: 13, marginTop: 2 },
  description: { fontSize: 14, lineHeight: 19, paddingHorizontal: 14, paddingBottom: 12 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 14 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  personText: { flex: 1 },
  personName: { fontSize: 16, fontWeight: '500' },
  personLabel: { fontSize: 13, marginTop: 1 },
  nobody: { fontSize: 14, paddingHorizontal: 14, paddingBottom: 12 },
});
