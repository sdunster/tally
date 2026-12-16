import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ContactListItem } from '@/contacts/ContactListItem';
import type { ContactRow } from '@/contacts/db';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';
import { formatSaved } from '@/offline/format';
import { useOffline } from '@/offline/OfflineContext';
import { isInstanceScope, type SyncType } from '@/offline/types';
import { SharedContactRow } from '@/sharedcontacts/components/SharedContactRow';
import type { SharedContact } from '@/sharedcontacts/types';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

import type { SearchResult } from './db';
import { ResultRow } from './ResultRow';
import { SECTIONS } from './results';
import { useOpenResult } from './useOpenResult';
import { MOST, useSearch, type Found } from './useSearch';

type Item = { kind: 'member'; member: ContactRow } | { kind: 'record'; result: SearchResult };
// `total` is null when there are more than were counted.
type Section = { type: SyncType; title: string; data: Item[]; total: number | null };

const NONE: ReadonlySet<SyncType> = new Set();

function sectionsFor({ members, moreMembers, groups }: Found): Section[] {
  return SECTIONS.flatMap(({ type, title }): Section[] => {
    if (type === 'MEMBER') {
      const data = members.map((member): Item => ({ kind: 'member', member }));
      return data.length ? [{ type, title, data, total: moreMembers ? null : data.length }] : [];
    }
    const group = groups.find((g) => g.type === type);
    if (!group?.results.length) return [];
    return [{ type, title, data: group.results.map((result) => ({ kind: 'record', result })), total: group.total }];
  });
}

// What Search covers, and what it doesn't, so that something it can't find doesn't look like
// something that doesn't exist.
function Covers({ c }: { c: Palette }) {
  const { notesRetired } = useInstanceFeatures();
  const not = ['Tasks', 'calendar events', 'reservations', 'agendas', 'photos', ...(notesRetired ? [] : ['Notes'])];
  return (
    <>
      <Text style={[styles.message, { color: c.textMuted }]}>
        Search finds members, shared contacts, on-call roles, equipment, documents, checklists and map pins.
      </Text>
      <Text style={[styles.message, { color: c.textMuted }]}>
        {not.join(', ')} and the text inside PDFs aren’t searched yet.
      </Text>
    </>
  );
}

// How old the phone's copy is, or that it isn't all there.
function Saved({ c }: { c: Palette }) {
  const { status } = useOffline();
  const complete = status.lastSyncedAt != null;
  return (
    <Text style={[styles.message, { color: complete ? c.textMuted : c.orange }]}>
      {complete
        ? `Last updated ${formatSaved(status.lastSyncedAt!)}.`
        : 'Your units haven’t finished downloading to this phone, so results may be incomplete.'}
    </Text>
  );
}

// Search: everything in the phone's offline copy that matches, by type, each opening the
// thing itself. It only reads the local database, so it works the same without a connection.
export function SearchScreen() {
  const c = usePalette();
  const [query, setQuery] = useState('');
  // The types showing all their results, until the search changes.
  const [expanded, setExpanded] = useState(NONE);
  const { found, loading } = useSearch(query, expanded);
  const { status } = useOffline();
  const open = useOpenResult();

  const sections = useMemo(() => sectionsFor(found), [found]);
  const searching = query.trim().length > 0;
  // Worth saying whose a result is only when there's more than one unit.
  const units = useMemo(() => {
    const named = status.scopes.filter((s) => !isInstanceScope(s.scope));
    return new Map(named.length > 1 ? named.map((s) => [s.scope, s.name]) : []);
  }, [status.scopes]);

  const type = (text: string) => {
    setQuery(text);
    setExpanded(NONE);
  };

  const renderItem = ({ item }: { item: Item }) => {
    if (item.kind === 'member') return <ContactListItem contact={item.member} c={c} />;
    const { result } = item;
    const unit = units.get(result.scope);
    if (result.type === 'SHARED_CONTACT') {
      return (
        <View style={{ backgroundColor: c.surface }}>
          <SharedContactRow contact={result.data as SharedContact} unit={unit} c={c} />
        </View>
      );
    }
    return <ResultRow result={result} unit={unit} onPress={open} c={c} />;
  };

  const renderFooter = ({ section }: { section: Section }) => {
    const { total, data } = section;
    if (total === data.length) return null;
    if (expanded.has(section.type)) {
      // Still fetching the rest, unless this is as many as are shown.
      return data.length < MOST ? null : (
        <Text style={[styles.more, { color: c.textMuted }]}>
          Showing the first {MOST}. Type more to narrow it down.
        </Text>
      );
    }
    return (
      <Pressable
        onPress={() => setExpanded(new Set([...expanded, section.type]))}
        accessibilityRole="button"
        accessibilityLabel={`Show all ${section.title.toLowerCase()}`}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        <Text style={[styles.more, { color: c.accent }]}>
          {total == null ? 'Show all' : `Show all ${total.toLocaleString('en-AU')}`}
        </Text>
      </Pressable>
    );
  };

  return (
    <SectionList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      renderScrollComponent={renderKeyboardAwareScrollView}
      stickySectionHeadersEnabled={false}
      initialNumToRender={40}
      sections={sections}
      keyExtractor={(item) => (item.kind === 'member' ? item.member.id : `${item.result.type} ${item.result.id}`)}
      ListHeaderComponent={
        <View style={[styles.search, { backgroundColor: c.surfaceAlt }]}>
          <Ionicons name="search" size={18} color={c.textMuted} />
          <TextInput
            value={query}
            onChangeText={type}
            placeholder="Search Tally"
            accessibilityLabel="Search Tally"
            placeholderTextColor={c.textMuted}
            style={[styles.input, { color: c.text }]}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
        </View>
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          {searching && loading ? (
            <ActivityIndicator color={c.textMuted} />
          ) : (
            <>
              {searching ? (
                <Text style={[styles.nothing, { color: c.text }]}>Nothing matches “{query.trim()}”.</Text>
              ) : null}
              <Covers c={c} />
              <Saved c={c} />
            </>
          )}
        </View>
      }
      ListFooterComponent={sections.length && status.lastSyncedAt == null ? <Saved c={c} /> : undefined}
      ListFooterComponentStyle={styles.footer}
      renderSectionHeader={({ section }) => (
        <Text accessibilityRole="header" style={[styles.section, { color: c.textMuted }]}>
          {section.title}
        </Text>
      )}
      renderSectionFooter={renderFooter}
      renderItem={renderItem}
      ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: c.border }]} />}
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
  input: { flex: 1, fontSize: 16, height: '100%' },
  section: { fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 65 },
  more: { fontSize: 15, fontWeight: '500', paddingHorizontal: 16, paddingVertical: 12 },
  empty: { marginTop: 32, paddingHorizontal: 32, gap: 12 },
  nothing: { textAlign: 'center', fontSize: 16, fontWeight: '600' },
  message: { textAlign: 'center', fontSize: 15, lineHeight: 21 },
  footer: { paddingHorizontal: 32, paddingTop: 20 },
});
