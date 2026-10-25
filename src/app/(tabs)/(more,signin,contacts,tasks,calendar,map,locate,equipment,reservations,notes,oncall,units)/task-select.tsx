import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import { useTasksContext } from '@/tasks/TasksContext';
import type { TaskList } from '@/tasks/types';
import { usePalette } from '@/theme/useTheme';

type Item = { locationId: string; list: TaskList | null };

// Pick which unit, and which of its lists, the Tasks screen shows.
export default function SelectTasks() {
  const c = usePalette();
  const { api, locations, location, list, select } = useTasksContext();
  const [listsByLocation, setListsByLocation] = useState<Record<string, TaskList[]>>({});

  useEffect(() => {
    if (!locations) return;
    let cancelled = false;
    Promise.all(locations.map(async (l) => [l.id, await api.taskLists(l.id).catch(() => [])] as const)).then(
      (entries) => !cancelled && setListsByLocation(Object.fromEntries(entries)),
    );
    return () => {
      cancelled = true;
    };
  }, [api, locations]);

  const sections = (locations ?? []).map((l) => ({
    title: l.name,
    locationId: l.id,
    data: [
      { locationId: l.id, list: null },
      ...(listsByLocation[l.id] ?? []).map((list) => ({ locationId: l.id, list })),
    ] as Item[],
  }));

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          title: 'Show tasks for',
          headerRight: () => (
            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Done</Text>
            </Pressable>
          ),
        }}
      />
      {!locations ? (
        <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
      ) : (
        <SectionList
          sections={sections}
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
          keyExtractor={(item) => `${item.locationId}:${item.list?.id ?? 'all'}`}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{section.title.toUpperCase()}</Text>
              <Pressable
                onPress={() => {
                  select(section.locationId, null);
                  router.push('/task-lists');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Manage lists for ${section.title}`}
                hitSlop={8}
              >
                <Text style={{ color: c.accent, fontSize: 13, fontWeight: '600' }}>Manage lists</Text>
              </Pressable>
            </View>
          )}
          renderItem={({ item, index, section }) => {
            const selected = location?.id === item.locationId && (list?.id ?? null) === (item.list?.id ?? null);
            const first = index === 0;
            const last = index === section.data.length - 1;
            return (
              <Pressable
                onPress={() => {
                  select(item.locationId, item.list?.id ?? null);
                  router.back();
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.item,
                  { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 },
                  first && styles.firstItem,
                  last && styles.lastItem,
                  !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                <Ionicons name={item.list ? 'list' : 'albums'} size={18} color={c.textMuted} />
                <Text style={[styles.itemText, { color: c.text }]}>{item.list?.name ?? 'All tasks'}</Text>
                {selected ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 16,
    marginBottom: 6,
    marginHorizontal: 12,
  },
  sectionTitle: { fontSize: 13, fontWeight: '500' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  firstItem: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  lastItem: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  itemText: { flex: 1, fontSize: 16 },
});
