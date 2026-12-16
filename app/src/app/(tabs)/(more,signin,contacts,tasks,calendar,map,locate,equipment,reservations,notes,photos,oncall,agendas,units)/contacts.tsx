import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ContactListItem } from '@/contacts/ContactListItem';
import type { ContactsSyncStatus } from '@/contacts/context';
import { useContactsSync } from '@/contacts/ContactsContext';
import type { ContactRow as Row } from '@/contacts/db';
import { useContactSearch } from '@/contacts/useContactSearch';
import { RoleRow } from '@/oncall/components/RoleRow';
import { useOnCall } from '@/oncall/OnCallContext';
import type { OnCallRole } from '@/oncall/types';
import { memberContact, useRoleContacts } from '@/oncall/useRoleContacts';
import { SharedContactRow } from '@/sharedcontacts/components/SharedContactRow';
import { useSharedContacts } from '@/sharedcontacts/SharedContactsContext';
import { contactsMatching, type SharedContactSummary } from '@/sharedcontacts/types';
import type { Palette } from '@/theme/colors';
import { useOffline } from '@/offline/OfflineContext';
import { usePalette } from '@/theme/useTheme';

// "On call: Duty Officer, Duty Incident Commander (secondary)" for every member in a role,
// by person ID (also their contact ID).
function onCallLabels(roles: OnCallRole[] | null): Map<string, string> {
  const held = new Map<string, string[]>();
  const add = (id: string, label: string) => held.set(id, [...(held.get(id) ?? []), label]);
  for (const role of roles ?? []) {
    if (role.primary?.kind === 'MEMBER' && role.primary.id) add(role.primary.id, role.name);
    for (const p of role.secondaries) if (p.kind === 'MEMBER' && p.id) add(p.id, `${role.name} (secondary)`);
  }
  return new Map([...held].map(([id, labels]) => [id, `On call: ${labels.join(', ')}`]));
}

// Roles whose name contains every word of the search, ignoring case.
function rolesMatching(roles: OnCallRole[] | null, query: string): OnCallRole[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return roles ?? [];
  return (roles ?? []).filter((r) => words.every((w) => r.name.toLowerCase().includes(w)));
}

function formatAgo(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(at).toLocaleDateString();
}

function statusText(s: ContactsSyncStatus): string | null {
  if (s.syncing) {
    const { received = 0, total } = s.progress ?? {};
    if (total) return `Updating contacts… ${Math.min(received, total).toLocaleString()} of ${total.toLocaleString()}`;
    return 'Updating contacts…';
  }
  if (s.error) return s.count ? 'Couldn’t update · showing saved contacts' : `Couldn’t download contacts: ${s.error}`;
  if (s.lastSyncedAt) return `${s.count.toLocaleString()} members · updated ${formatAgo(s.lastSyncedAt)}`;
  return null;
}

// Section headers come from the sort key (preferred or first name), so they follow the
// same order as the rows.
function sectionsFor(rows: Row[]) {
  const sections: { title: string; data: Row[] }[] = [];
  for (const row of rows) {
    const first = row.sortKey[0]?.toUpperCase() ?? '#';
    const title = /[A-Z]/.test(first) ? first : '#';
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(row);
    else sections.push({ title, data: [row] });
  }
  return sections;
}

const openContact = (contact: SharedContactSummary) =>
  router.push({ pathname: '/shared-contact', params: { id: contact.id } });

// Contacts added by hand, a unit's or the statewide ones, in one card. `onAdd` adds an
// "Add a contact" row; contacts the member can't change aren't tappable.
function SharedContactsSection({
  title,
  contacts,
  onAdd,
  c,
}: {
  title: string;
  contacts: SharedContactSummary[];
  onAdd?: () => void;
  c: Palette;
}) {
  const { online } = useOffline();
  return (
    <View style={styles.shared}>
      <Text style={[styles.section, styles.sharedTitle, { color: c.textMuted }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {contacts.map((contact, i) => (
          <View key={contact.id}>
            {i > 0 ? <View style={[styles.cardSep, { backgroundColor: c.border }]} /> : null}
            <SharedContactRow
              contact={contact}
              onPress={contact.viewerCanEdit && online ? () => openContact(contact) : undefined}
              c={c}
            />
          </View>
        ))}
        {onAdd ? (
          <>
            {contacts.length ? <View style={[styles.cardSep, { backgroundColor: c.border }]} /> : null}
            <Pressable
              onPress={onAdd}
              accessibilityRole="button"
              style={({ pressed }) => [styles.add, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Ionicons name="add-circle-outline" size={20} color={c.accent} />
              <Text style={{ color: c.accent, fontSize: 16, fontWeight: '500' }}>Add a contact</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

export default function Contacts() {
  const c = usePalette();
  const [query, setQuery] = useState('');
  const { status, syncNow, enabled: directory } = useContactsSync();
  const { online } = useOffline();
  const { rows, loading, loadMore } = useContactSearch(query);
  const { location, roles, refresh: refreshOnCall } = useOnCall();
  const roleContacts = useRoleContacts(roles);
  const { unitContacts, stateContacts, canAddState, refresh: refreshShared } = useSharedContacts();
  const [refreshing, setRefreshing] = useState(false);

  const searching = query.trim().length > 0;
  const sections = useMemo(() => sectionsFor(rows), [rows]);
  const labels = useMemo(() => onCallLabels(roles), [roles]);
  const shownRoles = useMemo(() => rolesMatching(roles, query), [roles, query]);
  const shownUnitContacts = useMemo(() => contactsMatching(unitContacts, query), [unitContacts, query]);
  const shownStateContacts = useMemo(() => contactsMatching(stateContacts, query), [stateContacts, query]);
  // While searching, only the lists with a match show, and nothing can be added.
  const showUnitContacts = !!location && unitContacts !== null && (searching ? shownUnitContacts.length > 0 : true);
  const showStateContacts = searching ? shownStateContacts.length > 0 : !!stateContacts?.length || canAddState;
  const info = statusText(status);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([syncNow(), refreshOnCall(), refreshShared()]);
    } finally {
      setRefreshing(false);
    }
  };

  // The full list of members is only reached through search.
  let empty: ReactNode = null;
  // Without the member directory (an instance that doesn't sync it), Contacts is just the
  // on-call and shared contacts above, with nothing to download.
  if (!searching) {
    if (!directory) empty = null;
    else if (status.syncing && !status.count) empty = <ActivityIndicator color={c.textMuted} />;
    else if (status.error && !status.count) empty = 'Pull down to try again.';
    // Just signed in: the first download starts shortly after (see ContactsContext).
    else if (!status.count && !status.lastSyncedAt) empty = 'Contacts will start downloading soon.';
    else empty = 'Search to find a member.';
  } else if (!shownRoles.length && !shownUnitContacts.length && !shownStateContacts.length) {
    empty = loading ? (
      <ActivityIndicator color={c.textMuted} />
    ) : directory ? (
      `No members match “${query.trim()}”.`
    ) : (
      `Nothing matches “${query.trim()}”.`
    );
  }

  return (
    <SectionList
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      sections={sections}
      keyExtractor={(item) => item.id}
      stickySectionHeadersEnabled={false}
      onEndReached={loadMore}
      onEndReachedThreshold={1.5}
      initialNumToRender={20}
      windowSize={11}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.textMuted} />}
      ListHeaderComponent={
        <>
          <View style={[styles.search, { backgroundColor: c.surfaceAlt }]}>
            <Ionicons name="search" size={18} color={c.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search name, unit, role, skill or number"
              placeholderTextColor={c.textMuted}
              style={[styles.searchInput, { color: c.text }]}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
              returnKeyType="search"
            />
          </View>
          {info ? <Text style={[styles.status, { color: c.textMuted }]}>{info}</Text> : null}
          {location && shownRoles.length ? (
            <View style={styles.onCall}>
              <Text style={[styles.section, styles.onCallTitle, { color: c.textMuted }]}>
                On call · {location.name}
              </Text>
              <View style={styles.card}>
                {shownRoles.map((role, i) => (
                  <View key={role.id}>
                    {i > 0 ? <View style={[styles.roleSep, { backgroundColor: c.border }]} /> : null}
                    <RoleRow
                      role={role}
                      contact={role.primary ? memberContact(roleContacts, role.primary) : undefined}
                      c={c}
                    />
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {location && showUnitContacts ? (
            <SharedContactsSection
              title={location.name}
              contacts={shownUnitContacts}
              onAdd={
                searching || !online
                  ? undefined
                  : () => router.push({ pathname: '/shared-contact', params: { scope: 'unit' } })
              }
              c={c}
            />
          ) : null}
          {showStateContacts ? (
            <SharedContactsSection
              title="Statewide"
              contacts={shownStateContacts}
              onAdd={
                searching || !canAddState || !online
                  ? undefined
                  : () => router.push({ pathname: '/shared-contact', params: { scope: 'state' } })
              }
              c={c}
            />
          ) : null}
        </>
      }
      ListEmptyComponent={
        typeof empty === 'string' ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>{empty}</Text>
        ) : (
          <View style={styles.emptyBox}>{empty}</View>
        )
      }
      renderSectionHeader={({ section }) => (
        <Text style={[styles.section, { color: c.textMuted }]}>{section.title}</Text>
      )}
      renderItem={({ item }) => <ContactListItem contact={item} note={labels.get(item.id)} c={c} />}
      ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: c.border }]} />}
      contentContainerStyle={styles.list}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 24 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 16, height: '100%' },
  status: { fontSize: 12, paddingHorizontal: 20, paddingTop: 4 },
  section: { fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  onCall: { paddingHorizontal: 16, gap: 6 },
  onCallTitle: { paddingHorizontal: 0, paddingBottom: 0 },
  shared: { paddingHorizontal: 16, paddingTop: 10 },
  sharedTitle: { paddingHorizontal: 0, paddingTop: 6 },
  card: { borderRadius: 12, overflow: 'hidden' },
  roleSep: { height: StyleSheet.hairlineWidth, marginLeft: 60 },
  cardSep: { height: StyleSheet.hairlineWidth, marginLeft: 62 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15 },
  emptyBox: { marginTop: 40, alignItems: 'center' },
});
