import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useContactsSync } from '@/contacts/ContactsContext';
import { countMembersByUnit } from '@/contacts/db';
import { shortAccreditations } from '@/directory/accreditations';
import { useDirectory } from '@/directory/DirectoryContext';
import { matchesUnit } from '@/directory/search';
import { UnitSubtitle } from '@/directory/UnitSubtitle';
import { usePalette } from '@/theme/useTheme';

// How many members the directory on this device lists at each unit, by location id. Null
// until counted.
function useMemberCounts(): Map<string, number> | null {
  const db = useSQLiteContext();
  const { version } = useContactsSync();
  const [counts, setCounts] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    let cancelled = false;
    countMembersByUnit(db).then(
      (m) => {
        if (!cancelled) setCounts(m);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [db, version]);
  return counts;
}

// Every unit in the state (and the zones and State Headquarters), searchable by name or
// code. Each shows its member count and available
// rescue accreditations. Tapping one opens its details.
export default function Units() {
  const c = usePalette();
  const { units, error, refreshing, refresh } = useDirectory();
  const [search, setSearch] = useState('');
  const members = useMemberCounts();

  if (!units) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={refresh} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const shown = units.filter((u) => matchesUnit(u, search));

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={shown}
      keyExtractor={(u) => u.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={[styles.search, { backgroundColor: c.surface }]}>
            <Ionicons name="search" size={18} color={c.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={`Search ${units.length} units`}
              placeholderTextColor={c.textMuted}
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="Search units by name or code"
              style={[styles.searchInput, { color: c.text }]}
            />
          </View>
          {error ? <Text style={[styles.footnote, { color: c.danger }]}>{error}</Text> : null}
        </View>
      }
      ListEmptyComponent={
        <Text style={[styles.empty, { color: c.textMuted }]}>
          {search.trim() ? `No units match “${search.trim()}”.` : 'No units.'}
        </Text>
      }
      renderItem={({ item, index }) => {
        const last = index === shown.length - 1;
        return (
          <Pressable
            onPress={() => router.push({ pathname: '/unit', params: { id: item.id } })}
            accessibilityRole="button"
            accessibilityLabel={[item.name, item.code].filter(Boolean).join(', ')}
            style={({ pressed }) => [
              styles.item,
              { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 },
              index === 0 && styles.firstItem,
              last && styles.lastItem,
              !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            ]}
          >
            <View style={[styles.code, { backgroundColor: c.surfaceAlt }]}>
              {item.code ? (
                <Text style={[styles.codeText, { color: c.text }]}>{item.code}</Text>
              ) : (
                <Ionicons name="business" size={16} color={c.textMuted} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemText, { color: c.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              <UnitSubtitle
                members={members ? (members.get(item.id) ?? 0) : undefined}
                accreditations={shortAccreditations(item.accreditations)}
                background={c.surface}
                c={c}
              />
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 16, paddingBottom: 48 },
  header: { gap: 8, marginBottom: 16 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  firstItem: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  lastItem: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  code: { width: 48, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  codeText: { fontSize: 13, fontWeight: '700', letterSpacing: 1 },
  itemText: { fontSize: 16 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 16 },
});
