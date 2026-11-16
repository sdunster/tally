import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useAvailability } from '@/availability/AvailabilityContext';
import { STATUS_STYLES, StatusPicker } from '@/availability/components/StatusPicker';
import {
  answeredCount,
  countPart,
  formatFullDay,
  myAnswer,
  PART_LABELS,
  STATUSES,
  summarise,
  type StatusCounts,
} from '@/availability/logic';
import type { AvailabilityData, AvailabilityStatus, Part } from '@/availability/types';
import { showError } from '@/tasks/confirm';
import { formatDay } from '@/tasks/dates';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const PARTS: { part: Part; icon: 'sunny' | 'moon' }[] = [
  { part: 'day', icon: 'sunny' },
  { part: 'night', icon: 'moon' },
];

// How many members gave each answer, as the buttons' own icons and colours.
function Counts({ counts, c }: { counts: StatusCounts; c: Palette }) {
  const given = STATUSES.filter((status) => counts[status] > 0);
  return (
    <View style={styles.counts} accessible accessibilityLabel={summarise(counts) ?? 'No answers yet'}>
      {given.length === 0 ? (
        <Text style={[styles.count, { color: c.textMuted, fontWeight: '400' }]}>No answers</Text>
      ) : (
        given.map((status) => {
          const { icon, color } = STATUS_STYLES[status];
          return (
            <View key={status} style={styles.countItem}>
              <Ionicons name={icon} size={14} color={c[color]} />
              <Text style={[styles.count, { color: c.text }]}>{counts[status]}</Text>
            </View>
          );
        })
      )}
    </View>
  );
}

function DayCard({
  date,
  today,
  data,
  onSet,
  c,
}: {
  date: string;
  today: string;
  data: AvailabilityData;
  onSet: (part: Part, status: AvailabilityStatus | null) => void;
  c: Palette;
}) {
  const mine = myAnswer(data.entries, date);
  const relative = formatDay(date, today);
  const full = formatFullDay(date, today);
  const answered = answeredCount(data.entries, date);
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <Pressable
        onPress={() => router.push({ pathname: '/availability-day', params: { date } })}
        accessibilityRole="button"
        accessibilityLabel={`${relative === full ? full : `${relative}, ${full}`}. ${answered} of ${data.members.length} answered. See who`}
        style={({ pressed }) => [styles.cardHeader, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={1}>
          {relative}
          {relative === full ? null : <Text style={{ color: c.textMuted, fontWeight: '400' }}> · {full}</Text>}
        </Text>
        <Text style={[styles.answered, { color: c.textMuted }]}>
          {answered} of {data.members.length}
        </Text>
        <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
      </Pressable>
      {PARTS.map(({ part, icon }) => (
        <View key={part} style={styles.part}>
          <View style={styles.partName}>
            <Ionicons name={icon} size={16} color={c.textMuted} />
            <Text style={[styles.partLabel, { color: c.text }]}>{PART_LABELS[part]}</Text>
          </View>
          <StatusPicker label={PART_LABELS[part]} value={mine[part]} onChange={(s) => onSet(part, s)} c={c} />
          <Counts counts={countPart(data.entries, date, part)} c={c} />
        </View>
      ))}
      {mine.note ? (
        <Text style={[styles.note, { color: c.textMuted }]} numberOfLines={1}>
          Your note: {mine.note}
        </Text>
      ) : null}
    </View>
  );
}

// The days ahead at a unit: say when you're available, and see how many others are.
export default function Availability() {
  const c = usePalette();
  const { location, locations, days, data, error, refreshing, refresh, setMine } = useAvailability();

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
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
      data={data ? days : []}
      keyExtractor={(day) => day}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <Pressable
            onPress={() => router.push('/availability-select')}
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
          {data ? (
            <Text style={[styles.hint, { color: c.textMuted }]}>
              Tell your unit when it can call on you. Tap a day to see who is available.
            </Text>
          ) : null}
          {data && error ? <Text style={[styles.hint, { color: c.danger }]}>{error}</Text> : null}
        </View>
      }
      ListEmptyComponent={
        error ? (
          <Text style={[styles.empty, { color: c.danger }]}>{error}</Text>
        ) : (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        )
      }
      renderItem={({ item }) => (
        <DayCard
          date={item}
          today={days[0]}
          data={data!}
          onSet={(part, status) =>
            setMine(item, { [part]: status }).catch((e) => showError('Couldn’t save your availability', e))
          }
          c={c}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  header: { gap: 12, marginBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 14, paddingHorizontal: 4 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
  card: { borderRadius: 12, paddingHorizontal: 14, paddingBottom: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12 },
  cardTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  answered: { fontSize: 13 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  partName: { flexDirection: 'row', alignItems: 'center', gap: 6, width: 64 },
  partLabel: { fontSize: 15 },
  counts: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10 },
  countItem: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  count: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  note: { fontSize: 13, marginTop: 8 },
});
