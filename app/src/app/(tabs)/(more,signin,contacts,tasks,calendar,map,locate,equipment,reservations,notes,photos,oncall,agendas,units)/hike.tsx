import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  describeTarget,
  elapsed,
  EMPTY_RUN,
  formatDistance,
  formatDuration,
  formatGap,
  ON_PACE,
  progress,
  type Target,
  type TargetProgress,
} from '@/hike/logic';
import { saveRun, useHike } from '@/hike/store';
import { confirm } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

// Trail-marker yellow: easy to find at a glance, with dark text in either scheme.
const MARKER = '#FFD21F';

// Re-renders twice a second while `active`, so the clock and countdowns move.
function useTick(active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

// Mounted only while a hike is running, so the phone doesn't lock mid-lap.
function KeepScreenOn() {
  useKeepAwake('hike');
  return null;
}

type Status = { text: string; tone: 'ahead' | 'behind' | 'even' };

function status(target: Target, p: TargetProgress, started: boolean): Status {
  if (target.time === null) {
    return p.reachedAt !== null
      ? { text: `Done at ${formatDuration(p.reachedAt)}`, tone: 'even' }
      : { text: `${formatDistance(target.distance - p.covered)} to go`, tone: 'even' };
  }
  const diff = p.diff ?? 0;
  if (p.reachedAt !== null) {
    return diff >= 0
      ? { text: `Made it, ${formatGap(diff)} spare`, tone: 'ahead' }
      : { text: `Missed by ${formatGap(diff)}`, tone: 'behind' };
  }
  if (!started) return { text: 'Not started', tone: 'even' };
  if (Math.abs(diff) < ON_PACE) return { text: 'On pace', tone: 'even' };
  return diff > 0
    ? { text: `Ahead ${formatGap(diff)}`, tone: 'ahead' }
    : { text: `Behind ${formatGap(diff)}`, tone: 'behind' };
}

function TargetCard({
  target,
  p,
  started,
  scale,
  c,
}: {
  target: Target;
  p: TargetProgress;
  started: boolean;
  scale: number;
  c: Palette;
}) {
  // A target that's been reached folds down to one line, leaving room for the ones still
  // to go; tap it to see its numbers again.
  const [open, setOpen] = useState(false);
  const s = status(target, p, started);
  const toneColor = s.tone === 'ahead' ? c.green : s.tone === 'behind' ? c.danger : c.textMuted;
  const reached = p.reachedAt !== null;

  let hint: string | null = null;
  if (started && target.time !== null && !reached && p.neededPerLap !== null) {
    if (p.neededPerLap <= 0) hint = 'The target time has passed';
    else if (s.tone === 'behind') hint = `Pick up the pace: ${formatDuration(p.neededPerLap)} a lap from here`;
  }

  const stats: [string, string][] = [['Laps', `${p.lapsDone} of ${p.lapsNeeded}`]];
  if (target.time === null) {
    if (!reached) stats.push(['Finish at this pace', p.projected !== null ? formatDuration(p.projected) : '–']);
  } else if (reached) {
    stats.push(['Finished', formatDuration(p.reachedAt ?? 0)], ['Target', formatDuration(target.time)]);
  } else {
    const nextIn = p.nextLapIn ?? 0;
    stats.push(
      started && nextIn < 0
        ? ['Next lap overdue', formatDuration(-nextIn)]
        : ['Next lap due in', formatDuration(started ? nextIn : (p.targetPerLap ?? 0))],
      ['Target a lap', formatDuration(p.targetPerLap ?? 0)],
      ['Finish at this pace', p.projected !== null ? formatDuration(p.projected) : '–'],
    );
  }

  const laneWidth = `${(target.distance / scale) * 100}%` as const;
  const label = `${describeTarget(target)}. ${s.text}.${hint ? ` ${hint}.` : ''} ${stats
    .map(([k, v]) => `${k} ${v}`)
    .join('. ')}`;

  const collapsed = reached && !open;

  return (
    <Pressable
      onPress={reached ? () => setOpen((o) => !o) : undefined}
      disabled={!reached}
      accessible
      accessibilityRole={reached ? 'button' : undefined}
      accessibilityState={reached ? { expanded: open } : undefined}
      accessibilityLabel={collapsed ? `${describeTarget(target)}. ${s.text}.` : label}
      accessibilityHint={reached ? (open ? 'Hides the details' : 'Shows the details') : undefined}
      style={({ pressed }) => [
        styles.card,
        collapsed && styles.cardCollapsed,
        {
          backgroundColor: c.surface,
          borderColor: s.tone === 'behind' ? c.danger : c.surface,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <View style={styles.cardTop}>
        {reached ? <Ionicons name="checkmark-circle" size={collapsed ? 22 : 26} color={c.success} /> : null}
        <Text style={[styles.cardTitle, collapsed && styles.cardTitleCollapsed, { color: c.text }]}>
          {formatDistance(target.distance)}
          {target.time !== null ? (
            <Text style={[styles.cardTime, { color: c.textMuted }]}> in {formatDuration(target.time)}</Text>
          ) : null}
        </Text>
        <View
          style={[
            styles.pill,
            { backgroundColor: s.tone === 'even' ? c.surfaceAlt : s.tone === 'ahead' ? c.success : c.danger },
          ]}
        >
          <Text
            style={[
              styles.pillText,
              collapsed && styles.pillTextCollapsed,
              { color: s.tone === 'even' ? c.text : '#FFFFFF' },
            ]}
          >
            {s.text}
          </Text>
        </View>
        {reached ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.textMuted} /> : null}
      </View>
      {collapsed ? null : (
        <>
          {hint ? <Text style={[styles.hint, { color: toneColor }]}>{hint}</Text> : null}

          <View style={[styles.lane, { width: laneWidth, backgroundColor: c.surfaceAlt }]}>
            <View
              style={[
                styles.fill,
                { width: `${(p.covered / target.distance) * 100}%`, backgroundColor: reached ? c.success : c.text },
              ]}
            />
            {started && !reached && p.pacePosition !== null ? (
              <View style={[styles.ghost, { left: `${(p.pacePosition / target.distance) * 100}%` }]} />
            ) : null}
          </View>
          <View style={[styles.scale, { width: laneWidth }]}>
            <Text style={[styles.scaleText, { color: c.textMuted }]}>{formatDistance(p.covered)}</Text>
            <Text style={[styles.scaleText, { color: c.textMuted }]}>{formatDistance(target.distance)}</Text>
          </View>

          <View style={styles.stats}>
            {stats.map(([k, v]) => (
              <View key={k} style={styles.stat}>
                <Text style={[styles.statLabel, { color: c.textMuted }]}>{k}</Text>
                <Text style={[styles.statValue, { color: c.text }]}>{v}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </Pressable>
  );
}

// Count laps on a track against distance and time targets, such as 4 km in 55 minutes.
export default function Hike() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { config, run, loaded } = useHike();
  const running = run.start !== null && run.end === null;
  const now = useTick(running);
  const { seconds, laps } = elapsed(run, now);
  const n = laps.length;
  const started = run.start !== null;
  const scale = Math.max(config.lap, ...config.targets.map((t) => t.distance));
  const lastSplit = n ? laps[n - 1] - (n > 1 ? laps[n - 2] : 0) : null;

  const header = (
    <Stack.Screen
      options={{
        title: 'Hike tracker',
        headerRight: () => (
          <Pressable
            onPress={() => router.push('/hike-setup')}
            accessibilityRole="button"
            accessibilityLabel="Lap length and targets"
            hitSlop={8}
          >
            <Ionicons name="options-outline" size={26} color={c.accent} />
          </Pressable>
        ),
      }}
    />
  );

  if (!loaded) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  const lap = () => {
    if (run.end !== null) return;
    if (run.start === null) saveRun({ start: Date.now(), laps: [], end: null });
    else saveRun({ ...run, laps: [...run.laps, Date.now()] });
  };
  const undo = () => saveRun({ ...run, laps: run.laps.slice(0, -1) });
  const finish = () =>
    confirm('Finish this hike?', 'The clock stops. Your laps stay here until you start a new hike.', 'Finish', () =>
      saveRun({ ...run, end: Date.now() }),
    );
  const fresh = () =>
    confirm('Start a new hike?', 'This clears the laps from this one.', 'Clear laps', () => saveRun(EMPTY_RUN), true);

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {header}
      {running ? <KeepScreenOn /> : null}
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <View style={[styles.clock, { borderColor: c.text }]}>
          <View style={styles.clockMain}>
            <Text style={[styles.label, { color: c.textMuted }]}>{run.end !== null ? 'Finished in' : 'Elapsed'}</Text>
            <Text style={[styles.big, { color: c.text }]} accessibilityRole="timer">
              {formatDuration(seconds)}
            </Text>
          </View>
          <View style={styles.clockSide}>
            <Text style={[styles.label, { color: c.textMuted }]}>Distance</Text>
            <Text style={[styles.medium, { color: c.text }]}>{formatDistance(n * config.lap)}</Text>
            <Text style={[styles.label, { color: c.textMuted }]}>
              {lastSplit !== null
                ? `${n} ${n === 1 ? 'lap' : 'laps'} · last ${formatDuration(lastSplit)}`
                : `${formatDistance(config.lap)} laps`}
            </Text>
          </View>
        </View>

        {config.targets.map((t, i) => (
          <TargetCard
            key={`${i}-${t.distance}-${t.time}`}
            target={t}
            p={progress(t, config.lap, laps, seconds)}
            started={started}
            scale={scale}
            c={c}
          />
        ))}

        <Text style={[styles.section, { color: c.textMuted }]}>LAPS</Text>
        {n === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>
            {started
              ? 'Tap LAP each time you pass the start line.'
              : 'Tap START as you set off. The yellow circle on each timed target shows where its pace would have you.'}
          </Text>
        ) : (
          <View style={[styles.table, { backgroundColor: c.surface }]}>
            <View style={styles.tr}>
              {['Lap', 'Time', 'Total', 'Distance'].map((h) => (
                <Text key={h} style={[styles.th, { color: c.textMuted }]}>
                  {h}
                </Text>
              ))}
            </View>
            {laps
              .map((t, i) => (
                <View
                  key={i}
                  style={[styles.tr, { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth }]}
                >
                  <Text style={[styles.td, { color: c.text }]}>{i + 1}</Text>
                  <Text style={[styles.td, { color: c.text }]}>{formatDuration(t - (i ? laps[i - 1] : 0))}</Text>
                  <Text style={[styles.td, { color: c.text }]}>{formatDuration(t)}</Text>
                  <Text style={[styles.td, { color: c.text }]}>{formatDistance((i + 1) * config.lap)}</Text>
                </View>
              ))
              .reverse()}
          </View>
        )}

        {running ? (
          <Pressable onPress={finish} accessibilityRole="button" style={styles.textButton} hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Finish hike</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.dock,
          {
            backgroundColor: c.background,
            borderTopColor: c.border,
            // The screen already ends above the iOS tab bar; this clears the bar's own
            // margin above the home indicator, so the buttons sit just over it.
            paddingBottom: (Platform.OS === 'ios' ? insets.bottom : 0) + 12,
          },
        ]}
      >
        {run.end !== null ? (
          <Pressable
            onPress={fresh}
            accessibilityRole="button"
            accessibilityLabel="New hike"
            style={({ pressed }) => [
              styles.lapButton,
              styles.newHike,
              { backgroundColor: MARKER, transform: [{ translateY: pressed ? 2 : 0 }], opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="refresh" size={30} color="#14191D" />
            <Text style={[styles.lapText, { color: '#14191D', fontSize: 32 }]}>NEW HIKE</Text>
          </Pressable>
        ) : (
          <>
            <Pressable
              onPress={undo}
              disabled={n === 0}
              accessibilityRole="button"
              accessibilityLabel="Undo last lap"
              style={({ pressed }) => [
                styles.undo,
                { backgroundColor: c.surface, borderColor: c.border, opacity: n === 0 ? 0.4 : pressed ? 0.6 : 1 },
              ]}
            >
              <Ionicons name="arrow-undo" size={22} color={c.text} />
              <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>Undo</Text>
            </Pressable>
            <Pressable
              onPress={lap}
              accessibilityRole="button"
              accessibilityLabel={started ? `Lap. ${n} done so far` : 'Start'}
              style={({ pressed }) => [
                styles.lapButton,
                { backgroundColor: MARKER, transform: [{ translateY: pressed ? 2 : 0 }], opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={[styles.lapText, { color: '#14191D' }]}>{started ? 'LAP' : 'START'}</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  clock: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, paddingBottom: 12, borderBottomWidth: 2 },
  clockMain: { flex: 1 },
  clockSide: { alignItems: 'flex-end' },
  label: { fontSize: 14 },
  big: { fontSize: 64, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1, lineHeight: 70 },
  medium: { fontSize: 32, fontWeight: '700', fontVariant: ['tabular-nums'] },
  card: { borderRadius: 14, padding: 14, borderWidth: 2 },
  cardCollapsed: { paddingVertical: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  cardTitle: { flex: 1, fontSize: 24, fontWeight: '700' },
  cardTitleCollapsed: { fontSize: 18 },
  cardTime: { fontSize: 18, fontWeight: '600' },
  pill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  pillText: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  pillTextCollapsed: { fontSize: 14 },
  hint: { fontSize: 15, fontWeight: '600', marginTop: 6 },
  lane: { height: 18, borderRadius: 9, marginTop: 16 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 9 },
  ghost: {
    position: 'absolute',
    top: -6,
    width: 30,
    height: 30,
    marginLeft: -15,
    borderRadius: 15,
    borderWidth: 3,
    borderColor: MARKER,
    backgroundColor: 'rgba(255,210,31,0.3)',
  },
  scale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  scaleText: { fontSize: 13 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, rowGap: 8 },
  stat: { width: '50%', paddingRight: 8 },
  statLabel: { fontSize: 13 },
  statValue: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  section: { fontSize: 13, fontWeight: '600', marginTop: 8 },
  empty: { fontSize: 15 },
  table: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 },
  tr: { flexDirection: 'row', paddingVertical: 8 },
  th: { flex: 1, fontSize: 13, fontWeight: '600', textAlign: 'right' },
  td: { flex: 1, fontSize: 16, textAlign: 'right', fontVariant: ['tabular-nums'] },
  textButton: { alignSelf: 'center', paddingVertical: 12 },
  dock: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  undo: { width: 76, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  lapButton: { flex: 1, height: 84, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  newHike: { flexDirection: 'row', gap: 10 },
  lapText: { fontSize: 40, fontWeight: '800', letterSpacing: 1 },
});
