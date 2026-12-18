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
import { resultDetail, SECTIONS, SERVER_SECTIONS, serverDetail } from './results';
import type { ServerGroup, ServerResult, ServerType } from './server';
import { openServerResult, useOpenResult } from './useOpenResult';
import { MOST, useSearch, type Found } from './useSearch';
import { SERVER_MOST, useServerSearch, type ServerState } from './useServerSearch';

type Item =
  | { kind: 'member'; member: ContactRow }
  | { kind: 'record'; result: SearchResult }
  | { kind: 'server'; result: ServerResult };
// `total` is null when there are more than were counted. `server` is the group a section
// of the server's results came from.
type Section = { type: SyncType | ServerType; title: string; data: Item[]; total: number | null; server?: ServerGroup };

const NONE: ReadonlySet<string> = new Set();
const PHONE_APPS = new Map(SECTIONS.map(({ type, app }) => [type, app]));
const SERVER_APPS = new Map(SERVER_SECTIONS.map(({ type, app }) => [type, app]));

function serverSections(groups: ServerGroup[]): Section[] {
  return SERVER_SECTIONS.flatMap(({ type, title }): Section[] => {
    const group = groups.find((g) => g.type === type);
    if (!group?.results.length) return [];
    const data = group.results.map((result): Item => ({ kind: 'server', result }));
    return [{ type, title, data, total: group.more ? null : data.length, server: group }];
  });
}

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
  const not = ['Photos', 'checklist results', ...(notesRetired ? [] : ['Notes'])];
  return (
    <>
      <Text style={[styles.message, { color: c.textMuted }]}>
        Search finds members, shared contacts, on-call roles, equipment, what’s stowed on vehicles, documents,
        checklists and map pins on this phone, and tasks, calendar events, reservations and agendas when you’re online.
      </Text>
      <Text style={[styles.message, { color: c.textMuted }]}>
        {not.join(', ')} and the text inside PDFs aren’t searched yet.
      </Text>
    </>
  );
}

// How the server's part of the search is going, when there's something to say.
function ServerStatus({ state, retry, c }: { state: ServerState; retry: () => void; c: Palette }) {
  if (state === 'waiting') {
    return (
      <View style={styles.status}>
        <ActivityIndicator size="small" color={c.textMuted} />
        <Text style={[styles.message, { color: c.textMuted }]}>Searching tasks, events and meetings…</Text>
      </View>
    );
  }
  if (state === 'offline') {
    return (
      <Text style={[styles.message, { color: c.textMuted }]}>
        Tasks, events and meetings can’t be searched offline.
      </Text>
    );
  }
  if (state === 'failed') {
    return (
      <View style={styles.status}>
        <Text style={[styles.message, { color: c.textMuted }]}>Tasks, events and meetings couldn’t be searched.</Text>
        <Pressable
          onPress={retry}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <Text style={[styles.retry, { color: c.accent }]}>Try Again</Text>
        </Pressable>
      </View>
    );
  }
  return null;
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
// thing itself, then what the server finds of what isn't kept on the phone. The phone's
// part works the same without a connection.
export function SearchScreen() {
  const c = usePalette();
  const [query, setQuery] = useState('');
  // The types showing all their results, until the search changes.
  const [expanded, setExpanded] = useState(NONE);
  const { found, loading } = useSearch(query, expanded as ReadonlySet<SyncType>);
  const server = useServerSearch(query, expanded);
  const { status } = useOffline();
  const open = useOpenResult();

  const sections = useMemo(() => [...sectionsFor(found), ...serverSections(server.groups)], [found, server.groups]);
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
    if (item.kind === 'server') {
      const { result } = item;
      return (
        <ResultRow
          app={SERVER_APPS.get(result.type)!}
          title={result.title}
          detail={[...serverDetail(result), units.get(result.locationId) ?? '']}
          excerpt={result.excerpt}
          onPress={() => openServerResult(result)}
          c={c}
        />
      );
    }
    const { result } = item;
    const unit = units.get(result.scope);
    if (result.type === 'SHARED_CONTACT') {
      return (
        <View style={{ backgroundColor: c.surface }}>
          <SharedContactRow contact={result.data as SharedContact} unit={unit} c={c} />
        </View>
      );
    }
    return (
      <ResultRow
        app={PHONE_APPS.get(result.type)!}
        title={result.title}
        detail={[...resultDetail(result), unit ?? '']}
        excerpt={result.excerpt}
        onPress={() => open(result)}
        c={c}
      />
    );
  };

  const renderFooter = ({ section }: { section: Section }) => {
    const { total, data } = section;
    const older = section.server?.truncated ? (
      <Text style={[styles.note, { color: c.textMuted }]}>Only the most recent were searched.</Text>
    ) : null;
    if (total === data.length) return older;
    if (expanded.has(section.type)) {
      // Still fetching the rest, unless this is as many as are shown.
      const most = section.server ? SERVER_MOST : MOST;
      return data.length < most ? (
        older
      ) : (
        <>
          <Text style={[styles.more, { color: c.textMuted }]}>
            Showing the first {most}. Type more to narrow it down.
          </Text>
          {older}
        </>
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
        {older}
      </Pressable>
    );
  };

  // Nothing on the phone matched, and the server hasn't answered or can't.
  const serverPending = server.state === 'waiting' || server.state === 'offline' || server.state === 'failed';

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
          {searching && (loading || server.state === 'waiting') ? (
            <>
              <ActivityIndicator color={c.textMuted} />
              {!loading ? <ServerStatus state={server.state} retry={server.retry} c={c} /> : null}
            </>
          ) : (
            <>
              {searching ? (
                <Text style={[styles.nothing, { color: c.text }]}>
                  {serverPending ? 'Nothing on this phone matches' : 'Nothing matches'} “{query.trim()}”.
                </Text>
              ) : null}
              {searching ? <ServerStatus state={server.state} retry={server.retry} c={c} /> : null}
              <Covers c={c} />
              <Saved c={c} />
            </>
          )}
        </View>
      }
      ListFooterComponent={
        sections.length ? (
          <View style={styles.footerParts}>
            <ServerStatus state={server.state} retry={server.retry} c={c} />
            {status.lastSyncedAt == null ? <Saved c={c} /> : null}
          </View>
        ) : undefined
      }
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
  footerParts: { gap: 12 },
  status: { alignItems: 'center', gap: 8 },
  retry: { fontSize: 15, fontWeight: '600' },
  note: { fontSize: 13, paddingHorizontal: 16, paddingBottom: 8 },
});
