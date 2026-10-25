import { Ionicons } from '@expo/vector-icons';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { ContactActions } from '@/components/ContactActions';
import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useContactsSync, type ContactsSyncStatus } from '@/contacts/ContactsContext';
import type { ContactRow as Row } from '@/contacts/db';
import { displayName } from '@/contacts/types';
import { useContactSearch } from '@/contacts/useContactSearch';
import { RoleCard } from '@/oncall/components/RoleCard';
import { useOnCall } from '@/oncall/OnCallContext';
import type { OnCallRole } from '@/oncall/types';
import { useRoleContacts } from '@/oncall/useRoleContacts';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const ContactRow = memo(function ContactRow({
  contact,
  onCall,
  c,
}: {
  contact: Row;
  onCall: string | undefined;
  c: Palette;
}) {
  const name = displayName(contact);
  const sub = [contact.role, contact.unit].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, { backgroundColor: c.surface }]}>
      <Avatar name={name} size={42} />
      <View style={styles.rowText}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        {onCall ? (
          <Text style={[styles.sub, { color: c.accent }]} numberOfLines={1}>
            {onCall}
          </Text>
        ) : null}
        {sub ? (
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <ContactActions name={name} mobile={contact.mobile} email={contact.email} c={c} />
    </View>
  );
});

// "On call: Duty Officer, Duty Incident Controller (secondary)" for everyone in a role.
function onCallLabels(roles: OnCallRole[] | null): Map<string, string> {
  const held = new Map<string, string[]>();
  const add = (id: string, label: string) => held.set(id, [...(held.get(id) ?? []), label]);
  for (const role of roles ?? []) {
    if (role.primary) add(role.primary.id, role.name);
    for (const p of role.secondaries) add(p.id, `${role.name} (secondary)`);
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

export default function Contacts() {
  const c = usePalette();
  const [query, setQuery] = useState('');
  const { status, syncNow } = useContactsSync();
  const { rows, loading, loadMore } = useContactSearch(query);
  const { location, roles, refresh: refreshOnCall } = useOnCall();
  const roleContacts = useRoleContacts(roles);
  const [refreshing, setRefreshing] = useState(false);

  const searching = query.trim().length > 0;
  const sections = useMemo(() => sectionsFor(rows), [rows]);
  const labels = useMemo(() => onCallLabels(roles), [roles]);
  const shownRoles = useMemo(() => rolesMatching(roles, query), [roles, query]);
  const info = statusText(status);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([syncNow(), refreshOnCall()]);
    } finally {
      setRefreshing(false);
    }
  };

  // The full list of members is only reached through search.
  let empty: ReactNode = null;
  if (!searching) {
    if (status.syncing && !status.count) empty = <ActivityIndicator color={c.textMuted} />;
    else if (status.error && !status.count) empty = 'Pull down to try again.';
    else empty = 'Search to find a member.';
  } else if (!shownRoles.length) {
    empty = loading ? <ActivityIndicator color={c.textMuted} /> : `No members match “${query.trim()}”.`;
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
              placeholder="Search name, unit, role or number"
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
              {shownRoles.map((role) => (
                <RoleCard key={role.id} role={role} contacts={roleContacts} c={c} />
              ))}
            </View>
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
      renderItem={({ item }) => <ContactRow contact={item} onCall={labels.get(item.id)} c={c} />}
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  rowText: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  sub: { fontSize: 13, marginTop: 2 },
  onCall: { paddingHorizontal: 16, gap: 10 },
  onCallTitle: { paddingHorizontal: 0, paddingBottom: 0 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15 },
  emptyBox: { marginTop: 40, alignItems: 'center' },
});
