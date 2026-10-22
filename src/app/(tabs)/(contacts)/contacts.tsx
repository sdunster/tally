import { Ionicons } from '@expo/vector-icons';
import { memo, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Avatar } from '@/components/Avatar';
import { useContactsSync, type ContactsSyncStatus } from '@/contacts/ContactsContext';
import type { ContactRow as Row } from '@/contacts/db';
import { displayName } from '@/contacts/types';
import { useContactSearch } from '@/contacts/useContactSearch';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

async function open(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Not available', 'This device can’t open that link.');
  }
}

function ActionButton({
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

const ContactRow = memo(function ContactRow({ contact, c }: { contact: Row; c: Palette }) {
  const name = displayName(contact);
  const tel = contact.mobile?.replace(/[^\d+]/g, '');
  const sub = [contact.role, contact.unit].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, { backgroundColor: c.surface }]}>
      <Avatar name={name} size={42} />
      <View style={styles.rowText}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        {sub ? (
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {tel ? (
        <>
          <ActionButton icon="call" label={`Call ${name}`} onPress={() => open(`tel:${tel}`)} c={c} />
          <ActionButton icon="chatbubble" label={`Message ${name}`} onPress={() => open(`sms:${tel}`)} c={c} />
        </>
      ) : null}
      {contact.email ? (
        <ActionButton icon="mail" label={`Email ${name}`} onPress={() => open(`mailto:${contact.email}`)} c={c} />
      ) : null}
    </View>
  );
});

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
  const [refreshing, setRefreshing] = useState(false);

  const sections = useMemo(() => sectionsFor(rows), [rows]);
  const info = statusText(status);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await syncNow();
    } finally {
      setRefreshing(false);
    }
  };

  let empty: ReactNode = null;
  if (!loading) {
    if (query.trim()) empty = `No members match “${query}”.`;
    else if (status.syncing) empty = <ActivityIndicator color={c.textMuted} />;
    else if (status.error) empty = 'Pull down to try again.';
    else empty = 'No contacts yet.';
  }

  return (
    <SectionList
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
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
        </>
      }
      ListEmptyComponent={
        typeof empty === 'string' ? <Text style={[styles.empty, { color: c.textMuted }]}>{empty}</Text> : (
          <View style={styles.emptyBox}>{empty}</View>
        )
      }
      renderSectionHeader={({ section }) => (
        <Text style={[styles.section, { color: c.textMuted }]}>{section.title}</Text>
      )}
      renderItem={({ item }) => <ContactRow contact={item} c={c} />}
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
  action: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15 },
  emptyBox: { marginTop: 40, alignItems: 'center' },
});
