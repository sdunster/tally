import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAnimatedHeaderHeight } from 'expo-router/native-stack';
import { type ComponentProps, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { typeInfo } from '@/equipment/types';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

import { buildTimelineRows, TOTAL_DAYS, timelineRange, type TimelineRange } from './timeline';
import { underWay } from './time';
import { forYouAlone, type Reservation } from './types';

const DAY_WIDTH = 56;
const MIN_BAR_WIDTH = 28;
const NAME_WIDTH = 104;
const HEADER_HEIGHT = 48;
const LANE_HEIGHT = 28;
const LANE_GAP = 4;
const ROW_PAD = 6;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// From iOS 26 the header is see-through and the screen runs under it, so the day header has to
// stick below the header rather than at the top of the screen. Elsewhere the screen already
// starts below the header.
const HEADER_OVER_SCREEN = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;

const rowHeight = (laneCount: number) => ROW_PAD * 2 + laneCount * LANE_HEIGHT + (laneCount - 1) * LANE_GAP;

// Day columns' background: weekends tinted, a line between days, today highlighted. One
// absolutely positioned view per day, drawn once behind all the rows.
function DayLines({ range, c }: { range: TimelineRange; c: Palette }) {
  const lines = [];
  for (let i = 0; i < TOTAL_DAYS; i++) {
    const day = new Date(range.dayStarts[i] * 1000).getDay();
    const today = i === range.todayIndex;
    lines.push(
      <View
        key={i}
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: i * DAY_WIDTH,
          width: DAY_WIDTH,
          borderLeftWidth: StyleSheet.hairlineWidth,
          borderLeftColor: c.border,
          backgroundColor: today ? `${c.accent}1F` : day === 0 || day === 6 ? `${c.surfaceAlt}99` : undefined,
        }}
      />,
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {lines}
    </View>
  );
}

function DayHeader({ range, c }: { range: TimelineRange; c: Palette }) {
  const cells = [];
  for (let i = 0; i < TOTAL_DAYS; i++) {
    const d = new Date(range.dayStarts[i] * 1000);
    const today = i === range.todayIndex;
    cells.push(
      <View
        key={i}
        style={[styles.dayCell, { borderLeftColor: c.border }, today && { backgroundColor: c.accent }]}
        accessibilityLabel={`${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${today ? ', today' : ''}`}
      >
        <Text style={[styles.dayName, { color: today ? c.accentText : c.textMuted }]}>{WEEKDAYS[d.getDay()]}</Text>
        <Text style={[styles.dayDate, { color: today ? c.accentText : c.text }]}>
          {d.getDate()} {MONTHS[d.getMonth()]}
        </Text>
      </View>,
    );
  }
  return <View style={styles.dayRow}>{cells}</View>;
}

// Sticks the day header to the bottom of the navigation header, following it as the large
// title collapses. ScrollView's own sticky header only allows for an explicit contentInset,
// not the one iOS adds under the header.
function StickyBelowHeader({
  scrollAnimatedValue,
  onLayout,
  children,
}: ComponentProps<NonNullable<ScrollViewProps['StickyHeaderComponent']>>) {
  const headerHeight = useAnimatedHeaderHeight();
  const [layoutY, setLayoutY] = useState(0);
  // The scroll value reads 0 until the first scroll, though the content actually starts scrolled
  // back by the header's height, so there's nothing to stick until a real value comes in.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (scrolled) return;
    const id = scrollAnimatedValue.addListener(() => setScrolled(true));
    return () => scrollAnimatedValue.removeListener(id);
  }, [scrolled, scrollAnimatedValue]);
  const translateY = Animated.add(scrollAnimatedValue, headerHeight).interpolate({
    inputRange: [layoutY, layoutY + 1],
    outputRange: [0, 1],
    extrapolateLeft: 'clamp',
  });
  return (
    <Animated.View
      onLayout={(e) => {
        setLayoutY(e.nativeEvent.layout.y);
        onLayout(e);
      }}
      style={{ zIndex: 10, transform: scrolled ? [{ translateY }] : [] }}
    >
      {children}
    </Animated.View>
  );
}

// A grid of days across and equipment down, with each reservation a bar in its equipment's
// row. Only equipment with a reservation in the 4 weeks before today to the 12 after is
// listed. The equipment names stay put while the grid scrolls sideways; the day header
// follows the grid's horizontal scroll and sticks below the navigation header. The screen's
// controls go in `header`, above the grid, so the whole screen is one scroll view (which lets
// the large title collapse and keeps the bottom clear of the tab bar).
export function ReservationsTimeline({
  header,
  items,
  error,
  refreshing,
  onRefresh,
}: {
  header: ReactNode;
  items: Reservation[] | null;
  error: string | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const c = usePalette();
  const range = useMemo(() => timelineRange(), []);
  const rows = useMemo(() => buildTimelineRows(items ?? [], range, DAY_WIDTH, MIN_BAR_WIDTH), [items, range]);
  const now = new Date();

  const headerRef = useRef<ScrollViewInstance>(null);
  const gridRef = useRef<ScrollViewInstance>(null);
  const placed = useRef(false);
  // Today, with the day before it showing, at the left edge.
  const startX = (range.todayIndex - 1) * DAY_WIDTH;

  const onGridScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    headerRef.current?.scrollTo({ x: e.nativeEvent.contentOffset.x, animated: false });
  }, []);

  // contentOffset only works on iOS, so scroll once the content is laid out.
  const place = useCallback(() => {
    if (placed.current) return;
    placed.current = true;
    gridRef.current?.scrollTo({ x: startX, animated: false });
    headerRef.current?.scrollTo({ x: startX, animated: false });
  }, [startX]);

  const scroll = (children: ReactNode, sticky: boolean) => (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      stickyHeaderIndices={sticky ? [1] : undefined}
      StickyHeaderComponent={sticky && HEADER_OVER_SCREEN ? StickyBelowHeader : undefined}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.controls}>{header}</View>
      {/* The day header is the second child, so it can stick. */}
      {children}
    </ScrollView>
  );

  if (items === null) {
    return scroll(
      error ? (
        <Text style={[styles.empty, { color: c.danger }]}>{error}</Text>
      ) : (
        <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
      ),
      false,
    );
  }
  if (rows.length === 0) {
    return scroll(
      <Text style={[styles.empty, { color: c.textMuted }]}>
        No reservations in the 4 weeks before today or the 12 weeks after. Reserve equipment with +.
      </Text>,
      false,
    );
  }

  const gridWidth = TOTAL_DAYS * DAY_WIDTH;
  return scroll(
    [
      <View key="days" style={[styles.headerWrap, { borderBottomColor: c.border, backgroundColor: c.surface }]}>
        <View style={[styles.corner, { borderRightColor: c.border }]}>
          <Text style={[styles.cornerText, { color: c.textMuted }]}>Equipment</Text>
        </View>
        <ScrollView
          ref={headerRef}
          horizontal
          scrollEnabled={false}
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: startX, y: 0 }}
          style={styles.fill}
        >
          <DayHeader range={range} c={c} />
        </ScrollView>
      </View>,
      <View key="grid" style={styles.body}>
        <View style={[styles.names, { borderRightColor: c.border, backgroundColor: c.surface }]}>
          {rows.map((row) => (
            <View
              key={row.equipmentId}
              style={[styles.nameCell, { height: rowHeight(row.laneCount), borderBottomColor: c.border }]}
            >
              <Ionicons name={typeInfo(row.type).icon} size={14} color={c.textMuted} />
              <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
                {row.name}
              </Text>
            </View>
          ))}
        </View>
        <ScrollView
          ref={gridRef}
          horizontal
          style={styles.fill}
          showsHorizontalScrollIndicator
          scrollEventThrottle={16}
          onScroll={onGridScroll}
          contentOffset={{ x: startX, y: 0 }}
          onContentSizeChange={place}
        >
          <View style={{ width: gridWidth, backgroundColor: c.background }}>
            <DayLines range={range} c={c} />
            {rows.map((row) => (
              <View
                key={row.equipmentId}
                style={[styles.gridRow, { height: rowHeight(row.laneCount), borderBottomColor: c.border }]}
              >
                {row.bars.map((bar) => {
                  const r = bar.reservation;
                  const who = forYouAlone(r) ? 'you' : r.reservedFor;
                  const live = underWay(r, now);
                  return (
                    <Pressable
                      key={r.id}
                      onPress={() => router.push({ pathname: '/reservation', params: { id: r.id } })}
                      accessibilityRole="button"
                      accessibilityLabel={`${row.name}, reserved for ${who}. Open`}
                      style={({ pressed }) => [
                        styles.bar,
                        {
                          left: bar.x,
                          width: bar.width,
                          top: ROW_PAD + bar.lane * (LANE_HEIGHT + LANE_GAP),
                          backgroundColor: live ? c.success : c.accent,
                          opacity: pressed ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.barText, { color: c.accentText }]} numberOfLines={1}>
                        {who}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>
      </View>,
    ],
    true,
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingBottom: 48 },
  controls: { padding: 16, paddingBottom: 8 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
  headerWrap: { flexDirection: 'row', height: HEADER_HEIGHT, borderBottomWidth: StyleSheet.hairlineWidth },
  corner: {
    width: NAME_WIDTH,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  cornerText: { fontSize: 12, fontWeight: '600' },
  dayRow: { flexDirection: 'row' },
  dayCell: {
    width: DAY_WIDTH,
    height: HEADER_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  dayName: { fontSize: 11, fontWeight: '500' },
  dayDate: { fontSize: 12, fontWeight: '700' },
  body: { flexDirection: 'row', alignItems: 'flex-start' },
  names: { width: NAME_WIDTH, borderRightWidth: StyleSheet.hairlineWidth },
  nameCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { flex: 1, fontSize: 13, fontWeight: '600' },
  gridRow: { borderBottomWidth: StyleSheet.hairlineWidth },
  bar: {
    position: 'absolute',
    height: LANE_HEIGHT,
    borderRadius: 6,
    paddingHorizontal: 6,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  barText: { fontSize: 12, fontWeight: '600' },
});
