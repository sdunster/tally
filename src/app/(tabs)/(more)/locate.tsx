import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ShareDetails } from '@/locate/components/ShareDetails';
import { formatAgo, formatInterval, formatRemaining, formatTime, initials } from '@/locate/format';
import { useLocate } from '@/locate/LocateContext';
import { canUseBackgroundTask, startSharing, stopSharing, type StopReason } from '@/locate/sharer';
import { DEFAULT_DURATION_MINUTES, DEFAULT_INTERVAL_SECONDS, DURATIONS, INTERVALS, LOCATE_COLOR } from '@/locate/types';
import { useLocationShares } from '@/locate/useLocationShares';
import { useMapContext } from '@/map/MapContext';
import { useNow } from '@/signin/useNow';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const STOPPED_TEXT: Record<StopReason, string> = {
  stopped: 'You stopped sharing',
  ended: 'Your sharing time ran out',
  elsewhere: 'Sharing was stopped from another device',
  signedOut: 'Sharing stopped when you signed out',
};

// The form for starting a share: who sees it, for how long and how often it updates.
function StartCard({ c }: { c: Palette }) {
  const { location, locations, sharer } = useLocate();
  const [minutes, setMinutes] = useState(DEFAULT_DURATION_MINUTES);
  const [interval, setIntervalSeconds] = useState(DEFAULT_INTERVAL_SECONDS);
  const [background, setBackground] = useState<boolean | null>(null);
  const several = (locations?.length ?? 0) > 1;

  useEffect(() => {
    canUseBackgroundTask().then(setBackground, () => setBackground(false));
  }, []);

  if (!location) return null;

  const start = async () => {
    try {
      await startSharing({ location, durationMinutes: minutes, intervalSeconds: interval });
    } catch (e) {
      showError('Couldn’t start sharing', e);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <Text style={[styles.cardTitle, { color: c.text }]}>Share my location</Text>
      {sharer.stopped ? (
        <Text style={[styles.muted, { color: c.textMuted }]}>
          {STOPPED_TEXT[sharer.stopped.reason]} at {formatTime(sharer.stopped.at)}.
        </Text>
      ) : null}

      <Text style={[styles.label, { color: c.textMuted }]}>SHARE WITH</Text>
      <Pressable
        onPress={() => router.push('/locate-select')}
        disabled={!several}
        accessibilityRole="button"
        accessibilityLabel={several ? `Share with ${location.name}. Change unit` : `Share with ${location.name}`}
        style={({ pressed }) => [styles.unit, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
      >
        <Ionicons name="people" size={18} color={c.accent} />
        <Text style={[styles.unitText, { color: c.text }]} numberOfLines={1}>
          Members of {location.name}
        </Text>
        {several ? <Ionicons name="chevron-down" size={18} color={c.textMuted} /> : null}
      </Pressable>

      <Text style={[styles.label, { color: c.textMuted }]}>FOR</Text>
      <View style={styles.chips}>
        {DURATIONS.map((d) => {
          const selected = d.minutes === minutes;
          return (
            <Pressable
              key={d.minutes}
              onPress={() => setMinutes(d.minutes)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={[styles.chip, { backgroundColor: selected ? c.accent : c.surfaceAlt }]}
            >
              <Text style={[styles.chipText, { color: selected ? c.accentText : c.text }]}>{d.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, { color: c.textMuted }]}>UPDATE</Text>
      <View style={[styles.options, { backgroundColor: c.surfaceAlt }]}>
        {INTERVALS.map((o, i) => {
          const selected = o.seconds === interval;
          return (
            <Pressable
              key={o.seconds}
              onPress={() => setIntervalSeconds(o.seconds)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${o.label}, ${o.battery}`}
              style={[styles.option, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}
            >
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={selected ? c.accent : c.textMuted}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionText, { color: c.text }]}>{o.label}</Text>
                <View style={styles.battery}>
                  <Ionicons name={o.icon} size={14} color={c.textMuted} />
                  <Text style={[styles.batteryText, { color: c.textMuted }]}>{o.battery}</Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]}>
        <Ionicons name="eye-outline" size={18} color={c.info} style={styles.noticeIcon} />
        <Text style={[styles.noticeText, { color: c.text }]}>
          Your location will be shared with members of {location.name}. They’ll see you on the Unit Map, with how
          accurate your position is and when it last updated, until 7 minutes after your last update.
          {background === false ? ' Keep Tally open: this version can’t share from the background.' : ''}
        </Text>
      </View>

      <Pressable
        onPress={start}
        disabled={sharer.starting}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: c.accent, opacity: pressed || sharer.starting ? 0.6 : 1 },
        ]}
      >
        {sharer.starting ? (
          <ActivityIndicator color={c.accentText} />
        ) : (
          <>
            <Ionicons name="navigate" size={18} color={c.accentText} />
            <Text style={[styles.buttonText, { color: c.accentText }]}>
              Share for {DURATIONS.find((d) => d.minutes === minutes)?.label}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

// While sharing: with whom, until when, when it last sent, and Stop.
function SharingCard({ c }: { c: Palette }) {
  const { sharer } = useLocate();
  const now = useNow();
  const share = sharer.share;
  if (!share) return null;

  const stop = () =>
    confirm('Stop sharing your location?', `Members of ${share.location.name} will stop seeing you.`, 'Stop', () =>
      stopSharing().catch((e) => showError('Couldn’t stop sharing', e)),
    );

  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: LOCATE_COLOR, borderWidth: 2 }]}>
      <View style={styles.sharingHeader}>
        <Ionicons name="navigate-circle" size={28} color={LOCATE_COLOR} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: c.text }]}>Sharing your location</Text>
          <Text style={[styles.muted, { color: c.textMuted }]}>With members of {share.location.name}</Text>
        </View>
      </View>
      <Text style={[styles.remaining, { color: c.text }]}>
        Until {formatTime(share.endsAt)} · {formatRemaining(share.endsAt, now)}
      </Text>
      <Text style={[styles.muted, { color: c.textMuted }]}>
        Sending {formatInterval(share.intervalSeconds)}; last sent{' '}
        {sharer.lastSentAt ? formatAgo(sharer.lastSentAt, now) : 'not yet'}.
        {sharer.background
          ? ' Carries on with Tally in the background.'
          : ' Keep Tally open: it can’t share from the background here.'}
      </Text>
      {sharer.sendError ? (
        <Text style={[styles.muted, { color: c.danger }]}>
          Couldn’t send your latest position ({sharer.sendError}). Tally will keep trying.
        </Text>
      ) : null}
      <Pressable
        onPress={stop}
        disabled={sharer.stopping}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: c.danger, opacity: pressed || sharer.stopping ? 0.6 : 1 },
        ]}
      >
        {sharer.stopping ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Ionicons name="stop-circle" size={18} color="#fff" />
            <Text style={[styles.buttonText, { color: '#fff' }]}>Stop sharing</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

export default function Locate() {
  const c = usePalette();
  const { location, locations, sharer } = useLocate();
  // Who is sharing at the unit this device shares with (or would).
  const unit = sharer.share?.location ?? location;
  const { shares, error, refresh } = useLocationShares(unit?.id);
  const [refreshing, setRefreshing] = useState(false);
  const map = useMapContext();

  const openMap = (shareId?: string) => {
    if (!unit) return;
    map.select(unit.id, null);
    router.push({ pathname: '/map', params: shareId ? { share: shareId } : {} });
  };

  if (!unit) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: 'Locate' }} />
        {locations && locations.length === 0 ? (
          <Text style={[styles.muted, { color: c.textMuted }]}>You don’t have access to any units in SESLogin.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await refresh();
            setRefreshing(false);
          }}
        />
      }
    >
      <Stack.Screen options={{ title: 'Locate' }} />
      {sharer.share ? <SharingCard c={c} /> : <StartCard c={c} />}

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>SHARING AT {unit.name.toUpperCase()}</Text>
        <Pressable onPress={() => openMap()} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: c.accent, fontSize: 13, fontWeight: '600' }}>Show map</Text>
        </Pressable>
      </View>
      {error ? <Text style={[styles.muted, { color: c.danger }]}>{error}</Text> : null}
      {shares === null && !error ? <ActivityIndicator color={c.accent} /> : null}
      {shares?.length === 0 ? (
        <Text style={[styles.muted, { color: c.textMuted, textAlign: 'center' }]}>
          Nobody is sharing their location here right now.
        </Text>
      ) : null}
      {shares?.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => openMap(s.id)}
          accessibilityRole="button"
          accessibilityLabel={`${s.name}. Show on the map`}
          style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}
        >
          <View style={styles.personHeader}>
            <View style={[styles.avatar, { backgroundColor: s.active ? LOCATE_COLOR : c.textMuted }]}>
              <Text style={styles.avatarText}>{initials(s.name)}</Text>
            </View>
            <Text style={[styles.personName, { color: c.text }]} numberOfLines={1}>
              {s.name}
              {s.isMine ? ' (you)' : ''}
            </Text>
            <Ionicons name="map-outline" size={18} color={c.textMuted} />
          </View>
          <ShareDetails share={s} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  card: { borderRadius: 14, padding: 14, gap: 10 },
  cardTitle: { fontSize: 18, fontWeight: '600' },
  muted: { fontSize: 14, lineHeight: 19 },
  label: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  unit: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10 },
  unitText: { flex: 1, fontSize: 16 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 },
  chipText: { fontSize: 15, fontWeight: '600' },
  options: { borderRadius: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 12 },
  optionText: { fontSize: 16 },
  battery: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  batteryText: { fontSize: 13 },
  notice: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 10 },
  noticeIcon: { marginTop: 1 },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 19 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    minHeight: 50,
  },
  buttonText: { fontSize: 17, fontWeight: '600' },
  sharingHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  remaining: { fontSize: 22, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 8,
    marginHorizontal: 4,
  },
  sectionTitle: { fontSize: 13, fontWeight: '500', flex: 1 },
  personHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  personName: { flex: 1, fontSize: 16, fontWeight: '600' },
});
