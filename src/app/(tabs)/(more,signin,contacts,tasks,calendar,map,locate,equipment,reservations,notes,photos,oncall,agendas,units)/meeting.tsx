import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAgendas } from '@/agendas/AgendasContext';
import { StatusChip } from '@/agendas/components/StatusChip';
import { fullWhen } from '@/agendas/logic';
import type { Meeting } from '@/agendas/types';
import { usePalette } from '@/theme/useTheme';

// One meeting: its title, status, time and description. The agenda itself comes later.
export default function MeetingScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, version } = useAgendas();
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api.get(id).then(
        (found) => {
          if (found) {
            setMeeting(found);
            setError(null);
          } else {
            setMeeting(null);
            setError('This meeting has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the meeting'),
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
        title: 'Meeting',
        headerRight: () =>
          meeting ? (
            <Pressable
              onPress={() => router.push({ pathname: '/meeting-edit', params: { id: meeting.id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!meeting) {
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
      <View style={styles.head}>
        <Text style={[styles.title, { color: c.text }]} accessibilityRole="header" selectable>
          {meeting.title}
        </Text>
        <View style={styles.meta}>
          <StatusChip status={meeting.status} c={c} />
          <Text style={[styles.when, { color: c.textMuted }]}>{fullWhen(meeting.startsAt)}</Text>
        </View>
      </View>
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
      {meeting.description ? (
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          <Text style={[styles.description, { color: c.text }]} selectable>
            {meeting.description}
          </Text>
        </View>
      ) : null}
      {meeting.createdBy ? (
        <Text style={[styles.footnote, { color: c.textMuted }]}>
          {[`Planned by ${meeting.createdBy}`, meeting.updatedBy ? `last changed by ${meeting.updatedBy}` : null]
            .filter(Boolean)
            .join(', ')}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  head: { gap: 6 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  when: { fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden' },
  description: { fontSize: 16, lineHeight: 22, padding: 14 },
  footnote: { fontSize: 13, textAlign: 'center' },
});
