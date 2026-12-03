import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { groupByDay, HistoryEventRow, useHistoryApi, type ChangeEvent, type HistoryEntityType } from '@/history';
import { usePalette } from '@/theme/useTheme';

// One record's history, newest first under a heading for each day: who changed what, and
// how. Opened from the History row at the foot of the record's screen; over a record
// edited in a modal (`sheet`), it's a modal too, closed with Done.
export default function History() {
  const c = usePalette();
  const { type, id, title, sheet } = useLocalSearchParams<{
    type: HistoryEntityType;
    id: string;
    title?: string;
    sheet?: string;
  }>();
  const api = useHistoryApi();
  const [events, setEvents] = useState<ChangeEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api.get(type, id).then(
        (found) => {
          if (found) {
            setEvents(found);
            setError(null);
          } else {
            setError('This has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the history'),
      ),
    [api, type, id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const screen = (
    <Stack.Screen
      options={{
        title: title ? `History of ${title}` : 'History',
        headerRight:
          sheet === '1'
            ? () => (
                <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
                  <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Done</Text>
                </Pressable>
              )
            : undefined,
      }}
    />
  );

  if (!events) {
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

  const days = groupByDay(events);

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      {days.length === 0 ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>
          No changes recorded yet. Changes made from now on will show here.
        </Text>
      ) : (
        days.map(({ day, events: dayEvents }) => (
          <View key={day} style={styles.section}>
            <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{day.toUpperCase()}</Text>
            <View style={[styles.card, { backgroundColor: c.surface }]}>
              {dayEvents.map((e, i) => (
                <HistoryEventRow key={e.id} event={e} last={i === dayEvents.length - 1} c={c} />
              ))}
            </View>
          </View>
        ))
      )}
      {error ? <Text style={[styles.empty, { color: c.danger }]}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15, lineHeight: 21 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
});
