import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useChecklists } from '@/checklists/ChecklistsContext';
import { itemCount } from '@/checklists/items';
import type { Checklist } from '@/checklists/types';
import { usePalette } from '@/theme/useTheme';

// One checklist: what it is for and what it checks. Everything is changed with Edit.
export default function ChecklistDetail() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, version } = useChecklists();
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

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const screen = (
    <Stack.Screen
      options={{
        title: checklist?.name ?? 'Checklist',
        headerRight: () =>
          checklist ? (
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
      {checklist.description ? (
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          <Text style={[styles.description, { color: c.text }]} selectable>
            {checklist.description}
          </Text>
        </View>
      ) : null}
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}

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
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  item: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  number: { fontSize: 16, minWidth: 22, fontVariant: ['tabular-nums'] },
  itemText: { flex: 1, fontSize: 16, lineHeight: 21 },
  footnote: { fontSize: 13, marginLeft: 12 },
});
