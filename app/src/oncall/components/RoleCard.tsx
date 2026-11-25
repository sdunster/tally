import { Ionicons } from '@expo/vector-icons';
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { ContactActions } from '@/components/ContactActions';
import type { ContactRow } from '@/contacts/db';
import { displayName } from '@/contacts/types';
import { PartyAvatar } from '@/parties/PartyList';
import { useSharedContacts } from '@/sharedcontacts/SharedContactsContext';
import type { Palette } from '@/theme/colors';

import { formatSince } from '../OnCallContext';
import { personName, type OnCallPerson, type OnCallRole } from '../types';
import { memberContact } from '../useRoleContacts';

// Someone in a role, with buttons to call, text or email them, or `children` in their place.
// A member's details come from `contact` (the contacts database); a unit contact's from the
// shared contacts; free text has none.
export function PersonRow({
  person,
  label,
  contact,
  children,
  c,
}: {
  person: OnCallPerson;
  label: string;
  contact: ContactRow | undefined;
  children?: ReactNode;
  c: Palette;
}) {
  const { unitContacts } = useSharedContacts();
  const shared = person.kind === 'CONTACT' ? unitContacts?.find((k) => k.id === person.id) : undefined;
  // The contacts database (SESLogin's directory) has the preferred name; the person record only has the one they signed up with.
  const name = contact ? displayName(contact) : personName(person);
  const detail = person.kind === 'CONTACT' ? 'Unit contact' : person.kind === 'TEXT' ? null : contact?.unit;
  return (
    <View style={styles.person}>
      {person.kind === 'MEMBER' ? <Avatar name={name} size={36} /> : <PartyAvatar party={person} size={36} c={c} />}
      <View style={styles.personText}>
        <Text style={[styles.personName, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.personLabel, { color: c.textMuted }]} numberOfLines={1}>
          {[label, detail].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {children ??
        (shared ? (
          <ContactActions name={name} mobile={shared.phone} email={shared.email} sms={shared.phoneCanSms} c={c} />
        ) : (
          <ContactActions name={name} mobile={contact?.mobile} email={contact?.email} c={c} />
        ))}
    </View>
  );
}

// One on-call role: its name and phone, who is primary and anyone else in it, with
// buttons to call, text or email each of them. `onPress` makes the name tappable, and
// `showPhone={false}` leaves out the role's own phone.
export const RoleCard = memo(function RoleCard({
  role,
  contacts,
  onPress,
  showPhone = true,
  c,
}: {
  role: OnCallRole;
  contacts: Map<string, ContactRow>;
  onPress?: () => void;
  showPhone?: boolean;
  c: Palette;
}) {
  const phone = showPhone ? role.phone : null;
  const meta = [phone, role.membersChangedAt ? formatSince(role.membersChangedAt) : null].filter(Boolean);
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
        {phone ? <ContactActions name={role.name} mobile={phone} email={null} c={c} /> : null}
        {onPress ? (
          <Pressable onPress={onPress} accessible={false} hitSlop={8}>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {role.primary ? (
        <>
          <View style={[styles.sep, { backgroundColor: c.border }]} />
          <PersonRow person={role.primary} label="Primary" contact={memberContact(contacts, role.primary)} c={c} />
          {role.secondaries.map((p) => (
            <View key={p.id}>
              <View style={[styles.sep, { backgroundColor: c.border }]} />
              <PersonRow person={p} label="Secondary" contact={memberContact(contacts, p)} c={c} />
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
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 14 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  personText: { flex: 1 },
  personName: { fontSize: 16, fontWeight: '500' },
  personLabel: { fontSize: 13, marginTop: 1 },
  nobody: { fontSize: 14, paddingHorizontal: 14, paddingBottom: 12 },
});
