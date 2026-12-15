import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useChecklists } from '@/checklists/ChecklistsContext';
import { RunRow } from '@/checklists/components/RunRow';
import { itemCount } from '@/checklists/items';
import type { Checklist } from '@/checklists/types';
import { useRuns } from '@/checklists/useRuns';
import { showError } from '@/tasks/confirm';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';

// One checklist: what it is for and what it checks, with Start to work through it, the
// runs of it in progress and its results. The checklist itself is changed with Edit.
export default function ChecklistDetail() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, version, changed } = useChecklists();
  const { online } = useOffline();
  const [starting, setStarting] = useState(false);
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api.checklist(id).then(
        (found) => {
          if (found) {
            setChecklist(found);
            setError(null);
          } else {
            setChecklist(null);
            setError('This checklist has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the checklist'),
      ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  const open = useRuns(checklist?.locationId ?? null, 'IN_PROGRESS', id);
  const results = useRuns(checklist?.locationId ?? null, 'FINISHED', id);
  const { reload: reloadOpen } = open;
  const { reload: reloadResults } = results;

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), reloadOpen(), reloadResults()]);
    setRefreshing(false);
  };

  const start = async () => {
    if (!checklist || starting) return;
    setStarting(true);
    try {
      const run = await api.startChecklist(checklist.id);
      changed();
      router.push({ pathname: '/checklist-run', params: { id: run.id } });
    } catch (e) {
      showError('Couldn’t start the checklist', e);
    } finally {
      setStarting(false);
    }
  };

  const screen = (
    <Stack.Screen
      options={{
        title: checklist?.name ?? 'Checklist',
        headerRight: () =>
          checklist && online ? (
            <Pressable
              onPress={() => router.push({ pathname: '/checklist-edit', params: { id: checklist.id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!checklist) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={load} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      <OfflineNotice />
      {checklist.description ? (
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          <Text style={[styles.description, { color: c.text }]} selectable>
            {checklist.description}
          </Text>
        </View>
      ) : null}
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}

      {online ? (
        <Pressable
          onPress={start}
          disabled={starting}
          accessibilityRole="button"
          style={({ pressed }) => [styles.start, { backgroundColor: c.accent, opacity: pressed || starting ? 0.6 : 1 }]}
        >
          {starting ? (
            <ActivityIndicator color={c.accentText} />
          ) : (
            <Text style={[styles.startText, { color: c.accentText }]}>Start</Text>
          )}
        </Pressable>
      ) : null}

      {open.runs && open.runs.length > 0 ? (
        <View style={styles.runs}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>IN PROGRESS</Text>
          {open.runs.map((run) => (
            <RunRow key={run.id} run={run} showName={false} c={c} />
          ))}
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>
          {itemCount(checklist.items.length).toUpperCase()}
        </Text>
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          {checklist.items.map((item, i) => (
            <View
              key={i}
              style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}
            >
              <Text style={[styles.number, { color: c.textMuted }]}>{i + 1}</Text>
              <Text style={[styles.itemText, { color: c.text }]}>{item}</Text>
            </View>
          ))}
        </View>
        {checklist.updatedBy ? (
          <Text style={[styles.footnote, { color: c.textMuted }]}>Last changed by {checklist.updatedBy}</Text>
        ) : null}
      </View>

      {results.runs && results.runs.length > 0 ? (
        <View style={styles.runs}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>RESULTS</Text>
          {results.runs.map((run) => (
            <RunRow key={run.id} run={run} showName={false} c={c} />
          ))}
          {results.more ? (
            <Pressable onPress={results.loadMore} accessibilityRole="button" style={styles.more} hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Show earlier</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <HistoryLink entityType="checklist" id={checklist.id} title={checklist.name} c={c} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden' },
  description: { fontSize: 16, lineHeight: 22, padding: 14 },
  section: { gap: 6 },
  start: { alignItems: 'center', justifyContent: 'center', padding: 14, borderRadius: 12, minHeight: 50 },
  startText: { fontSize: 16, fontWeight: '600' },
  runs: { gap: 8 },
  more: { alignItems: 'center', padding: 10 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  item: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  number: { fontSize: 16, minWidth: 22, fontVariant: ['tabular-nums'] },
  itemText: { flex: 1, fontSize: 16, lineHeight: 21 },
  footnote: { fontSize: 13, marginLeft: 12 },
});
