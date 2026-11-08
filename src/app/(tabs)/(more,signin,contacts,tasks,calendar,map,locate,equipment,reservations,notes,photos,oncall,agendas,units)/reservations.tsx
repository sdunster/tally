import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';

import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { typeInfo } from '@/equipment/types';
import { useReservationsContext } from '@/reservations/ReservationsContext';
import { ReservationsTimeline } from '@/reservations/ReservationsTimeline';
import { clashesWithin, formatRange, formatUntil, groupByDay, underWay } from '@/reservations/time';
import { forYouAlone, type Reservation } from '@/reservations/types';
import { timelineRange } from '@/reservations/timeline';
import { useReservations } from '@/reservations/useReservations';
import { Segmented } from '@/tasks/components/Segmented';
import { SopNoteBanner } from '@/sopnotes';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function ReservationRow({ item, clashCount, c }: { item: Reservation; clashCount: number; c: Palette }) {
  const now = new Date();
  const live = underWay(item, now);
  const names = item.equipment.map((e) => e.name);
  const icon = item.equipment.length === 1 ? typeInfo(item.equipment[0].type).icon : 'albums';
  const who = forYouAlone(item) ? 'you' : item.reservedFor;
  const when = live ? formatUntil(item.endTime, now) : formatRange(item, now);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/reservation', params: { id: item.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${names.join(', ') || 'Deleted equipment'}, ${when}, for ${who}${
        clashCount ? `, overlaps ${clashCount} other reservation${clashCount === 1 ? '' : 's'}` : ''
      }. Open`}
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.icon, { backgroundColor: c.surfaceAlt }]}>
        <Ionicons name={icon} size={20} color={c.textMuted} />
      </View>
      <View style={styles.rowBody}>
        <View style={styles.timeLine}>
          <Text style={[styles.time, { color: c.text }]} numberOfLines={2}>
            {when}
          </Text>
          {live ? (
            <View style={[styles.tag, { backgroundColor: c.success }]}>
              <Text style={styles.tagText}>Now</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.equipment, { color: c.text }]} numberOfLines={2}>
          {names.length ? names.join(', ') : 'Equipment deleted'}
        </Text>
        <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={1}>
          For {who}
        </Text>
        {clashCount ? (
          <View style={styles.warning}>
            <Ionicons name="warning" size={14} color={c.warning} />
            <Text style={[styles.warningText, { color: c.warning }]}>
              Overlaps {clashCount} other reservation{clashCount === 1 ? '' : 's'}
            </Text>
          </View>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

// The unit's upcoming reservations, soonest first, in sections by day.
export default function Reservations() {
  const c = usePalette();
  const { location, locations, error: contextError, reload } = useReservationsContext();
  const equipment = useEquipmentContext();
  const [view, setView] = useState<'list' | 'timeline'>('list');
  // The timeline reaches back 4 weeks, so it also loads reservations that have finished.
  const timelineStart = useMemo(() => timelineRange().startTime, []);
  const { items, error, refreshing, refresh } = useReservations(view === 'timeline' ? timelineStart : undefined);
  const sections = useMemo(() => groupByDay(items ?? []), [items]);
  const clashing = useMemo(() => clashesWithin(items ?? []), [items]);

  // Equipment is managed in its own app; open it on the same unit.
  const manageEquipment = () => {
    if (location) equipment.select(location.id);
    router.push('/equipment');
  };

  const header = (
    <Stack.Screen
      options={{
        title: 'Reservations',
        headerRight: () =>
          location ? (
            <Pressable
              onPress={() => router.push('/reservation')}
              accessibilityRole="button"
              accessibilityLabel="Reserve equipment"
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
        {contextError ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{contextError}</Text>
            <Pressable onPress={reload} accessibilityRole="button" hitSlop={8}>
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

  const controls = (
    <View style={styles.header}>
      {header}
      <View style={styles.headerRow}>
        <Pressable
          onPress={() => router.push('/reservation-select')}
          accessibilityRole="button"
          accessibilityLabel={`Showing reservations at ${location.name}. Change`}
          style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="people" size={18} color={c.accent} />
          <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
            {location.name}
          </Text>
          <Ionicons name="chevron-down" size={18} color={c.textMuted} />
        </Pressable>
        <Pressable
          onPress={manageEquipment}
          accessibilityRole="button"
          accessibilityLabel="Manage equipment"
          style={({ pressed }) => [styles.manage, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="construct" size={16} color={c.accent} />
          <Text style={[styles.manageText, { color: c.accent }]}>Equipment</Text>
        </Pressable>
      </View>
      <SopNoteBanner locationId={location.id} place="RESERVATIONS" />
      <Segmented
        options={[
          { value: 'list', label: 'List' },
          { value: 'timeline', label: 'Timeline' },
        ]}
        value={view}
        onChange={setView}
      />
      {error && items ? <Text style={{ color: c.danger }}>{error}</Text> : null}
    </View>
  );

  if (view === 'timeline') {
    return (
      <ReservationsTimeline header={controls} items={items} error={error} refreshing={refreshing} onRefresh={refresh} />
    );
  }

  return (
    <SectionList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      stickySectionHeadersEnabled={false}
      sections={sections}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={controls}
      renderSectionHeader={({ section }) => (
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{section.title.toUpperCase()}</Text>
      )}
      ListEmptyComponent={
        items === null && !error ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : (
          <Text style={[styles.empty, { color: error ? c.danger : c.textMuted }]}>
            {error ?? 'No upcoming reservations. Reserve equipment with +.'}
          </Text>
        )
      }
      renderItem={({ item }) => <ReservationRow item={item} clashCount={clashing.get(item.id)?.length ?? 0} c={c} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8, paddingBottom: 48 },
  header: { gap: 12, marginBottom: 4 },
  headerRow: { flexDirection: 'row', gap: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  manage: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 12 },
  manageText: { fontSize: 15, fontWeight: '600' },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 12 },
  icon: { width: 36, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  timeLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  time: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  tag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  tagText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  equipment: { fontSize: 16 },
  meta: { fontSize: 13 },
  warning: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  warningText: { fontSize: 13, fontWeight: '600' },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
});
