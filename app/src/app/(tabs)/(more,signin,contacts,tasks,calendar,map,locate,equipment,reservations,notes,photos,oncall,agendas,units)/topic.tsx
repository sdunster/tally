import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAgendas } from '@/agendas/AgendasContext';
import { presenterName } from '@/agendas/logic';
import type { AgendaItem } from '@/agendas/types';
import { LinkedItems } from '@/agendas/components/LinkedItems';
import { Avatar } from '@/components/Avatar';
import { NoteContent } from '@/notes/NoteContent';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';

// One topic of a meeting: its presenter, who added it, its text (Markdown, as in Notes) and
// what it links to. Edit changes it.
export default function TopicScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, version } = useAgendas();
  const [item, setItem] = useState<AgendaItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api.getItem(id).then(
        (found) => {
          if (found) {
            setItem(found);
            setError(null);
          } else {
            setItem(null);
            setError('This topic has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the topic'),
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
        title: 'Topic',
        headerRight: () =>
          item ? (
            <Pressable
              onPress={() => router.push({ pathname: '/topic-edit', params: { id: item.id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!item) {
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

  const name = presenterName(item);
  const addedByOther = !!item.createdBy && item.createdById !== item.presenterId;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}

      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <View style={styles.presenter}>
          <Avatar name={name} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.presenterName, { color: c.text }]} numberOfLines={1}>
              {name}
            </Text>
            <Text style={[styles.sub, { color: c.textMuted }]}>
              {addedByOther ? `Presenter · added by ${item.createdBy}` : 'Presenter'}
            </Text>
          </View>
        </View>
      </View>

      {item.text.trim() ? (
        <View style={[styles.card, styles.text, { backgroundColor: c.surface }]}>
          <NoteContent content={item.text} />
        </View>
      ) : null}

      <LinkedItems item={item} c={c} />

      <HistoryLink entityType="agenda_item" id={item.id} c={c} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden' },
  presenter: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  presenterName: { fontSize: 16, fontWeight: '600' },
  sub: { fontSize: 13, marginTop: 1 },
  text: { padding: 14 },
});
