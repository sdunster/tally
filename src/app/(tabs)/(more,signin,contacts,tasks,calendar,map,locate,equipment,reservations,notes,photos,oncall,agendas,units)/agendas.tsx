import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAgendas } from '@/agendas/AgendasContext';
import { StatusChip } from '@/agendas/components/StatusChip';
import { shortWhen, tileParts } from '@/agendas/logic';
import type { Meeting } from '@/agendas/types';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function MeetingRow({ meeting, last, c }: { meeting: Meeting; last: boolean; c: Palette }) {
  const { month, day } = tileParts(meeting.startsAt);
  const underWay = meeting.status === 'IN_PROGRESS';
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/meeting', params: { id: meeting.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${meeting.title}, ${shortWhen(meeting.startsAt)}${underWay ? ', in progress' : ''}. Open`}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={[styles.tile, { backgroundColor: underWay ? c.accent : c.surfaceAlt }]}>
        <Text style={[styles.tileMonth, { color: underWay ? c.accentText : c.textMuted }]}>{month}</Text>
        <Text style={[styles.tileDay, { color: underWay ? c.accentText : c.text }]}>{day}</Text>
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {meeting.title}
        </Text>
        <Text style={[styles.when, { color: c.textMuted }]} numberOfLines={1}>
          {shortWhen(meeting.startsAt)}
          {meeting.description ? ` · ${meeting.description.split('\n')[0]}` : ''}
        </Text>
      </View>
      {meeting.status === 'PLANNED' ? null : <StatusChip status={meeting.status} c={c} />}
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

function Group({ title, meetings, c }: { title: string; meetings: Meeting[]; c: Palette }) {
  if (meetings.length === 0) return null;
  return (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, { color: c.textMuted }]} accessibilityRole="header">
        {title.toUpperCase()}
      </Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {meetings.map((m, i) => (
          <MeetingRow key={m.id} meeting={m} last={i === meetings.length - 1} c={c} />
        ))}
      </View>
    </View>
  );
}

// A unit's meetings: those from today on, with one under way first, then the latest earlier ones.
export default function Agendas() {
  const c = usePalette();
  const { location, locations, lists, error, refreshing, refresh } = useAgendas();

  const header = (
    <Stack.Screen
      options={{
        title: 'Agendas',
        headerRight: () =>
          location ? (
            <Pressable
              onPress={() => router.push('/meeting-edit')}
              accessibilityRole="button"
              accessibilityLabel="New meeting"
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
          <Text style={[styles.empty, { color: c.textMuted }]}>You don’t have access to any units in SESLogin.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const several = (locations?.length ?? 0) > 1;
  const none = lists !== null && lists.upcoming.length === 0 && lists.past.length === 0;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {header}
      <Pressable
        onPress={() => router.push('/agendas-select')}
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

      {error ? <Text style={[styles.empty, { color: c.danger }]}>{error}</Text> : null}
      {lists === null && !error ? <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} /> : null}
      {none ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>
          No meetings yet. Plan one with +, then everyone in the unit can add topics to it.
        </Text>
      ) : null}
      {lists ? (
        <>
          <Group title="Upcoming" meetings={lists.upcoming} c={c} />
          <Group title="Past" meetings={lists.past} c={c} />
          {lists.upcoming.length === 0 && lists.past.length > 0 ? (
            <Text style={[styles.empty, { color: c.textMuted }]}>Nothing coming up. Plan a meeting with +.</Text>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  group: { gap: 6 },
  groupTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  tile: { width: 44, alignItems: 'center', borderRadius: 10, paddingVertical: 4 },
  tileMonth: { fontSize: 11, fontWeight: '700' },
  tileDay: { fontSize: 20, fontWeight: '700' },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '600' },
  when: { fontSize: 14 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 16, paddingHorizontal: 16 },
});
