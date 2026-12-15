import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useChecklists } from '@/checklists/ChecklistsContext';
import { RunRow } from '@/checklists/components/RunRow';
import { itemCount } from '@/checklists/items';
import type { Checklist } from '@/checklists/types';
import { useRuns } from '@/checklists/useRuns';
import type { Palette } from '@/theme/colors';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';

function ChecklistRow({ checklist, c }: { checklist: Checklist; c: Palette }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/checklist', params: { id: checklist.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${checklist.name}, ${itemCount(checklist.items.length)}`}
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={styles.body}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
          {checklist.name}
        </Text>
        {checklist.description ? (
          <Text style={[styles.description, { color: c.textMuted }]} numberOfLines={1}>
            {checklist.description}
          </Text>
        ) : null}
        <Text style={[styles.meta, { color: c.textMuted }]}>{itemCount(checklist.items.length)}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

// A unit's checklists, with the runs in progress above them and the latest results below.
export default function Checklists() {
  const c = usePalette();
  const { location, locations, checklists, error, refreshing, refresh: refreshChecklists } = useChecklists();
  const { online } = useOffline();
  const open = useRuns(location?.id ?? null, 'IN_PROGRESS');
  const results = useRuns(location?.id ?? null, 'FINISHED');
  const { reload: reloadOpen } = open;
  const { reload: reloadResults } = results;
  const refresh = async () => {
    await Promise.all([refreshChecklists(), reloadOpen(), reloadResults()]);
  };

  const header = (
    <Stack.Screen
      options={{
        title: 'Checklists',
        headerRight: () =>
          location && online ? (
            <Pressable
              onPress={() => router.push('/checklist-edit')}
              accessibilityRole="button"
              accessibilityLabel="New checklist"
              hitSlop={8}
            >
              <Ionicons name="add" size={28} color={c.accent} />
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={refresh} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : locations && locations.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>You don’t belong to any units yet.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const several = (locations?.length ?? 0) > 1;

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      data={checklists ?? []}
      keyExtractor={(l) => l.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          <OfflineNotice />
          <Pressable
            onPress={() => router.push('/checklists-select')}
            disabled={!several}
            accessibilityRole="button"
            accessibilityLabel={several ? `Showing ${location.name}. Change unit` : location.name}
            style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="people" size={18} color={c.accent} />
            <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
              {location.name}
            </Text>
            {several ? <Ionicons name="chevron-down" size={18} color={c.textMuted} /> : null}
          </Pressable>
          {open.runs && open.runs.length > 0 ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: c.textMuted }]}>IN PROGRESS</Text>
              {open.runs.map((run) => (
                <RunRow key={run.id} run={run} c={c} />
              ))}
            </View>
          ) : null}
          {checklists && checklists.length > 0 ? (
            <Text style={[styles.sectionTitle, { color: c.textMuted }]}>CHECKLISTS</Text>
          ) : null}
        </View>
      }
      ListFooterComponent={
        results.runs && results.runs.length > 0 ? (
          <View style={[styles.section, styles.results]}>
            <Text style={[styles.sectionTitle, { color: c.textMuted }]}>RESULTS</Text>
            {results.runs.map((run) => (
              <RunRow key={run.id} run={run} c={c} />
            ))}
            {results.more ? (
              <Pressable onPress={results.loadMore} accessibilityRole="button" style={styles.more} hitSlop={8}>
                <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Show earlier</Text>
              </Pressable>
            ) : null}
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        checklists === null && !error ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : (
          <Text style={[styles.empty, { color: error ? c.danger : c.textMuted }]}>
            {error ?? 'No checklists yet. Add one, such as a vehicle pre-start, with +.'}
          </Text>
        )
      }
      renderItem={({ item }) => <ChecklistRow checklist={item} c={c} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8 },
  header: { gap: 12, marginBottom: 4 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  results: { marginTop: 16 },
  more: { alignItems: 'center', padding: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, padding: 14, gap: 10 },
  body: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '600' },
  description: { fontSize: 14 },
  meta: { fontSize: 13 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
});
