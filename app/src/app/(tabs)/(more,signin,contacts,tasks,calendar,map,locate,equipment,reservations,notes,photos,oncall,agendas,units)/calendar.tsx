import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useCalendarContext } from '@/calendar/CalendarContext';
import { colorHex, RESERVATIONS_COLOR } from '@/calendar/colors';
import {
  byDay,
  dateToDay,
  dayTitle,
  isVisible,
  monthGrid,
  monthTitle,
  RESERVATIONS,
  timeOnDay,
  toggleSelection,
  WEEKDAY_INITIALS,
  type CalendarItem,
} from '@/calendar/time';
import { useCalendarItems } from '@/calendar/useCalendarItems';
import { SopNoteBanner } from '@/sopnotes';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const MAX_DOTS = 3;

function Chip({
  label,
  color,
  on,
  onPress,
  c,
}: {
  label: string;
  color?: string;
  on: boolean;
  onPress: () => void;
  c: Palette;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.chip, { backgroundColor: on ? c.text : c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      {color ? <View style={[styles.chipDot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.chipText, { color: on ? c.background : c.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function ItemRow({ item, day, c }: { item: CalendarItem; day: string; c: Palette }) {
  const when = timeOnDay(item, day);
  const open = () =>
    item.kind === 'reservation'
      ? router.push({ pathname: '/reservation', params: { id: item.id } })
      : router.push({ pathname: '/calendar-event', params: { id: item.id } });
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${item.kind === 'reservation' ? 'Reservation: ' : ''}${item.title}, ${when}${
        item.repeat ? ', repeats' : ''
      }. Open`}
      style={({ pressed }) => [styles.item, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.bar, { backgroundColor: item.color }]} />
      <View style={styles.itemBody}>
        <Text style={[styles.itemTitle, { color: c.text }]} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.itemMeta}>
          {item.kind === 'reservation' ? <Ionicons name="car" size={13} color={c.textMuted} /> : null}
          <Text style={[styles.itemTime, { color: c.textMuted }]}>{when}</Text>
          {item.repeat ? <Ionicons name="repeat" size={14} color={c.textMuted} /> : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

// The unit's calendar: a month at a time, with the picked day's events below. Pick
// calendars to show only theirs; with none picked, everything shows, reservations too.
export default function CalendarScreen() {
  const c = usePalette();
  const { location, locations, error: contextError, reload, calendars, picked, setPicked } = useCalendarContext();
  const today = dateToDay(new Date());
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selected, setSelected] = useState(today);

  const weeks = useMemo(() => monthGrid(month.year, month.month), [month]);
  const first = weeks[0][0];
  const last = weeks[weeks.length - 1][6];
  const { items, error, refreshing, refresh } = useCalendarItems(first, last);
  const days = useMemo(() => byDay((items ?? []).filter((i) => isVisible(i, picked))), [items, picked]);
  const dayItems = days.get(selected) ?? [];

  const goMonth = (delta: number) => {
    const d = new Date(month.year, month.month + delta, 1);
    setMonth({ year: d.getFullYear(), month: d.getMonth() });
    const thisMonth = dateToDay(d).slice(0, 7) === today.slice(0, 7);
    setSelected(thisMonth ? today : dateToDay(d));
  };
  const goToday = () => {
    const d = new Date();
    setMonth({ year: d.getFullYear(), month: d.getMonth() });
    setSelected(today);
  };
  const pickDay = (day: string) => {
    setSelected(day);
    const d = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, 1);
    if (d.getFullYear() !== month.year || d.getMonth() !== month.month) {
      setMonth({ year: d.getFullYear(), month: d.getMonth() });
    }
  };

  const header = (
    <Stack.Screen
      options={{
        title: 'Calendar',
        headerRight: () =>
          location ? (
            <Pressable
              onPress={() => router.push({ pathname: '/calendar-event', params: { day: selected } })}
              accessibilityRole="button"
              accessibilityLabel="Add event"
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

  const monthPrefix = `${month.year}-${String(month.month + 1).padStart(2, '0')}`;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {header}
      <View style={styles.headerRow}>
        <Pressable
          onPress={() => router.push('/calendar-select')}
          accessibilityRole="button"
          accessibilityLabel={`Showing the calendar at ${location.name}. Change`}
          style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="people" size={18} color={c.accent} />
          <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
            {location.name}
          </Text>
          <Ionicons name="chevron-down" size={18} color={c.textMuted} />
        </Pressable>
        <Pressable
          onPress={() => router.push('/calendar-calendars')}
          accessibilityRole="button"
          accessibilityLabel="Manage calendars"
          style={({ pressed }) => [styles.manage, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="color-palette" size={16} color={c.accent} />
          <Text style={[styles.manageText, { color: c.accent }]}>Calendars</Text>
        </Pressable>
      </View>
      <SopNoteBanner locationId={location.id} place="CALENDAR" />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label="All" on={picked.length === 0} onPress={() => setPicked([])} c={c} />
        <Chip
          label="Reservations"
          color={RESERVATIONS_COLOR}
          on={picked.includes(RESERVATIONS)}
          onPress={() => setPicked(toggleSelection(picked, RESERVATIONS))}
          c={c}
        />
        {calendars.map((cal) => (
          <Chip
            key={cal.id}
            label={cal.name}
            color={colorHex(cal.color)}
            on={picked.includes(cal.id)}
            onPress={() => setPicked(toggleSelection(picked, cal.id))}
            c={c}
          />
        ))}
      </ScrollView>

      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <View style={styles.monthRow}>
          <Text style={[styles.monthTitle, { color: c.text }]} accessibilityRole="header">
            {monthTitle(month.year, month.month)}
          </Text>
          <Pressable onPress={goToday} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Today</Text>
          </Pressable>
          <Pressable
            onPress={() => goMonth(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={22} color={c.accent} />
          </Pressable>
          <Pressable onPress={() => goMonth(1)} accessibilityRole="button" accessibilityLabel="Next month" hitSlop={8}>
            <Ionicons name="chevron-forward" size={22} color={c.accent} />
          </Pressable>
        </View>
        <View style={styles.week}>
          {WEEKDAY_INITIALS.map((w, i) => (
            <Text key={i} style={[styles.weekday, { color: c.textMuted }]}>
              {w}
            </Text>
          ))}
        </View>
        {weeks.map((week) => (
          <View key={week[0]} style={styles.week}>
            {week.map((day) => {
              const inMonth = day.startsWith(monthPrefix);
              const isSelected = day === selected;
              const isToday = day === today;
              const on = days.get(day) ?? [];
              const colors = [...new Set(on.map((i) => i.color))].slice(0, MAX_DOTS);
              return (
                <Pressable
                  key={day}
                  onPress={() => pickDay(day)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${dayTitle(day, today)}${on.length ? `, ${on.length} event${on.length === 1 ? '' : 's'}` : ''}`}
                  style={styles.cell}
                >
                  <View
                    style={[
                      styles.dayNumber,
                      isSelected && { backgroundColor: isToday ? c.accent : c.text },
                      !isSelected && isToday && { borderWidth: 1.5, borderColor: c.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        {
                          color: isSelected
                            ? isToday
                              ? c.accentText
                              : c.background
                            : isToday
                              ? c.accent
                              : inMonth
                                ? c.text
                                : c.textMuted,
                        },
                        (isToday || isSelected) && { fontWeight: '700' },
                      ]}
                    >
                      {Number(day.slice(8))}
                    </Text>
                  </View>
                  <View style={styles.dots}>
                    {colors.map((color) => (
                      <View key={color} style={[styles.dot, { backgroundColor: color }]} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{dayTitle(selected, today).toUpperCase()}</Text>
      {error ? <Text style={[styles.empty, { color: c.danger }]}>{error}</Text> : null}
      {items === null && !error ? (
        <ActivityIndicator color={c.accent} style={{ marginTop: 16 }} />
      ) : dayItems.length === 0 && !error ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>Nothing on this day. Add an event with +.</Text>
      ) : (
        <View style={styles.items}>
          {dayItems.map((item) => (
            <ItemRow key={item.key} item={item} day={selected} c={c} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  headerRow: { flexDirection: 'row', gap: 8 },
  picker: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  manage: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 12 },
  manageText: { fontSize: 15, fontWeight: '600' },
  chips: { gap: 8, paddingRight: 16 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  chipDot: { width: 10, height: 10, borderRadius: 5 },
  chipText: { fontSize: 14, fontWeight: '600', maxWidth: 180 },
  card: { borderRadius: 12, padding: 8, gap: 2 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 8, paddingVertical: 6 },
  monthTitle: { flex: 1, fontSize: 17, fontWeight: '700' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', paddingVertical: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3, gap: 2 },
  dayNumber: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15 },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12, marginTop: 8 },
  items: { gap: 8 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    paddingVertical: 10,
    paddingRight: 12,
    overflow: 'hidden',
  },
  bar: { width: 5, alignSelf: 'stretch', borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  itemBody: { flex: 1, gap: 2 },
  itemTitle: { fontSize: 16, fontWeight: '600' },
  itemMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  itemTime: { fontSize: 14 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 16, paddingHorizontal: 16 },
});
