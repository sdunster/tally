import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { Avatar } from '@/components/Avatar';
import { ActionButton, ContactActions, dialable, openUrl } from '@/components/ContactActions';
import { DetailRow, DetailSection } from '@/components/DetailSection';
import { useDirectory } from '@/directory/DirectoryContext';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

import { useContactsSync } from './ContactsContext';
import { getContactsByIds, type ContactRow } from './db';
import { displayName, syncedFromSes, type ContactPhone, type UnitAssignment } from './types';

// Where members change the details SES holds for them.
export const PORTAL_URL = 'https://example.com';

// Every number we have for the member. Contacts saved before the directory sent `phones`
// only have the mobile.
function phonesOf(contact: ContactRow): ContactPhone[] {
  if (contact.phones.length) return contact.phones;
  return contact.mobile ? [{ number: contact.mobile, types: ['Mobile'] }] : [];
}

// Australian mobiles (04…, +614…) and anything the directory marks for SMS can take a text.
function textable(p: ContactPhone, tel: string): boolean {
  return p.types.includes('SMS') || /^(\+?614|04)/.test(tel);
}

function Assignment({
  unit,
  onOpen,
  last,
  c,
}: {
  unit: UnitAssignment;
  onOpen: (() => void) | null;
  last: boolean;
  c: Palette;
}) {
  const name = [unit.name ?? 'Unnamed unit', unit.code ? `(${unit.code})` : null].filter(Boolean).join(' ');
  const titles = [...(unit.ranks ?? []), ...(unit.roles ?? []), ...(unit.positions ?? [])];
  const meta = [unit.isPrimary ? 'Primary unit' : null, unit.membershipType, unit.zone].filter(Boolean).join(' · ');
  return (
    <Pressable
      disabled={!onOpen}
      onPress={onOpen ?? undefined}
      accessibilityRole={onOpen ? 'button' : undefined}
      style={({ pressed }) => [
        styles.assignment,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.assignmentName, { color: c.text }]}>{name}</Text>
        {titles.length ? <Text style={[styles.assignmentTitles, { color: c.text }]}>{titles.join(', ')}</Text> : null}
        {meta ? <Text style={[styles.assignmentMeta, { color: c.textMuted }]}>{meta}</Text> : null}
      </View>
      {onOpen ? <Ionicons name="chevron-forward" size={18} color={c.textMuted} /> : null}
    </Pressable>
  );
}

// One member's details from the offline directory: how to reach them, their units with
// ranks and roles, and their SES qualifications. Used for any member's contact card and
// for the user's own details in their profile. `titleFromName` sets the screen title to
// the member's name.
export function ContactCard({
  id,
  onOpenUnit,
  titleFromName = false,
}: {
  id: string;
  onOpenUnit: (locationId: string) => void;
  titleFromName?: boolean;
}) {
  const c = usePalette();
  const db = useSQLiteContext();
  const { user } = useAuth();
  const { version } = useContactsSync();
  const { units: directory } = useDirectory();
  const [contact, setContact] = useState<ContactRow | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    getContactsByIds(db, [id]).then(
      (found) => {
        if (!cancelled) setContact(found.get(id) ?? null);
      },
      () => {
        if (!cancelled) setContact(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [db, id, version]);

  if (!contact) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {contact === null ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>
            {user?.id === id
              ? 'Your details aren’t in the directory yet.'
              : 'This member isn’t in the directory any more.'}
          </Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const name = displayName(contact);
  const phones = phonesOf(contact);
  const known = new Set(directory?.map((u) => u.id));
  // Older saved contacts have only the primary unit's name.
  const assignments: UnitAssignment[] = contact.units.length
    ? contact.units
    : contact.unit
      ? [
          {
            entityId: contact.locationId ?? '',
            name: contact.unit,
            locationId: contact.locationId ?? undefined,
            isPrimary: true,
          },
        ]
      : [];
  const tags = contact.capabilityTags.filter((t) => t.name);
  // SES owns these details, so members change their own in the member portal.
  const editInPortal = user?.id === contact.id && syncedFromSes(contact);

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
    >
      {titleFromName ? <Stack.Screen options={{ title: name }} /> : null}
      <View style={styles.hero}>
        <Avatar name={name} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: c.text }]} selectable>
            {name}
          </Text>
          {contact.preferredName && contact.preferredName !== contact.firstName ? (
            <Text style={[styles.sub, { color: c.textMuted }]}>
              {contact.firstName} {contact.lastName}
            </Text>
          ) : null}
          {contact.title ? <Text style={[styles.sub, { color: c.textMuted }]}>{contact.title}</Text> : null}
        </View>
        <ContactActions name={name} mobile={contact.mobile} email={contact.email} c={c} />
      </View>

      {editInPortal ? (
        <View style={styles.portal}>
          <Pressable
            onPress={() => WebBrowser.openBrowserAsync(PORTAL_URL)}
            accessibilityRole="link"
            accessibilityHint="Opens the member portal"
            style={({ pressed }) => [styles.portalButton, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="create-outline" size={20} color={c.accent} />
            <Text style={[styles.portalText, { color: c.accent }]}>Change your details in the member portal</Text>
            <Ionicons name="open-outline" size={18} color={c.textMuted} />
          </Pressable>
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            These details come from SES. Changes made in the member portal show here after the next sync.
          </Text>
        </View>
      ) : null}

      {phones.length ? (
        <DetailSection title="PHONE" c={c}>
          {phones.map((p, i) => {
            const tel = dialable(p.number);
            const label = p.types.length ? p.types.join(', ') : 'Phone';
            return (
              <DetailRow key={`${p.number}-${i}`} label={label} value={p.number} last={i === phones.length - 1} c={c}>
                {tel ? (
                  <>
                    <ActionButton icon="call" label={`Call ${p.number}`} onPress={() => openUrl(`tel:${tel}`)} c={c} />
                    {textable(p, tel) ? (
                      <ActionButton
                        icon="chatbubble"
                        label={`Message ${p.number}`}
                        onPress={() => openUrl(`sms:${tel}`)}
                        c={c}
                      />
                    ) : null}
                  </>
                ) : null}
              </DetailRow>
            );
          })}
        </DetailSection>
      ) : null}

      {contact.email ? (
        <DetailSection title="EMAIL" c={c}>
          <DetailRow label="Email" value={contact.email} last c={c}>
            <ActionButton
              icon="mail"
              label={`Email ${name}`}
              onPress={() => openUrl(`mailto:${contact.email}`)}
              c={c}
            />
          </DetailRow>
        </DetailSection>
      ) : null}

      {assignments.length ? (
        <DetailSection title="UNITS" c={c}>
          {assignments.map((u, i) => {
            const locationId = u.locationId;
            return (
              <Assignment
                key={`${u.entityId}-${i}`}
                unit={u}
                onOpen={locationId && known.has(locationId) ? () => onOpenUnit(locationId) : null}
                last={i === assignments.length - 1}
                c={c}
              />
            );
          })}
        </DetailSection>
      ) : null}

      {tags.length ? (
        <DetailSection title="CAPABILITIES" c={c}>
          <View style={styles.tags}>
            {tags.map((t) => (
              <Pressable
                key={t.id}
                disabled={!t.description}
                onPress={() => Alert.alert(t.name!, t.description)}
                accessibilityRole={t.description ? 'button' : 'text'}
                style={({ pressed }) => [styles.tag, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
              >
                <Text style={[styles.tagText, { color: c.text }]}>{t.name}</Text>
                {t.description ? <Ionicons name="information-circle-outline" size={14} color={c.textMuted} /> : null}
              </Pressable>
            ))}
          </View>
        </DetailSection>
      ) : null}

      {contact.memberNumber ? (
        <DetailSection title="MEMBER" c={c}>
          <DetailRow label="Member number" value={contact.memberNumber} last c={c} />
        </DetailSection>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 48, gap: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontSize: 22, fontWeight: '700' },
  sub: { fontSize: 15, marginTop: 2 },
  portal: { gap: 6 },
  portalButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  portalText: { flex: 1, fontSize: 16, fontWeight: '500' },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
  assignment: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  assignmentName: { fontSize: 16, fontWeight: '500' },
  assignmentTitles: { fontSize: 14, marginTop: 2 },
  assignmentMeta: { fontSize: 13, marginTop: 2 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  tagText: { fontSize: 14 },
});
