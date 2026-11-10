import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useNow } from '@/signin/useNow';
import { usePalette } from '@/theme/useTheme';

import {
  formatAccuracy,
  formatAgo,
  formatHeading,
  formatInterval,
  formatRemaining,
  formatSpeed,
  formatTime,
  isLate,
} from '../format';
import type { LocationShare } from '../types';

type IconName = ComponentProps<typeof Ionicons>['name'];

// A share's metadata: when it last updated, how accurate it is, how often it updates
// and until when, plus speed and altitude when the phone reported them.
export function ShareDetails({ share }: { share: LocationShare }) {
  const c = usePalette();
  const now = useNow();
  const late = share.active && isLate(share.updatedAt, share.intervalSeconds, now);
  const accuracy = formatAccuracy(share.accuracy);
  const speed = formatSpeed(share.speed);
  const heading = formatHeading(share.heading);
  // The fix itself can be older than when it arrived, if the phone was slow to get one.
  const fixAge = share.updatedAt - share.recordedAt > 60 ? `, position from ${formatTime(share.recordedAt)}` : '';

  const rows: { icon: IconName; text: string; color?: string }[] = [
    {
      icon: late ? 'alert-circle' : 'time-outline',
      text: `Updated ${formatAgo(share.updatedAt, now)} (${formatTime(share.updatedAt)})${fixAge}${late ? ' · late' : ''}`,
      color: late ? c.warning : undefined,
    },
    { icon: 'locate-outline', text: accuracy ? `Accurate to ${accuracy}` : 'Accuracy unknown' },
    { icon: 'refresh', text: `Updates ${formatInterval(share.intervalSeconds)}` },
    share.active
      ? {
          icon: 'hourglass-outline',
          text: `Sharing until ${formatTime(share.endsAt)} (${formatRemaining(share.endsAt, now)})`,
        }
      : {
          icon: 'stop-circle-outline',
          text: `Stopped sharing at ${formatTime(share.endsAt)}; showing until ${formatTime(share.visibleUntil)}`,
          color: c.textMuted,
        },
  ];
  if (speed)
    rows.push({ icon: 'speedometer-outline', text: heading ? `Moving ${heading} at ${speed}` : `Moving at ${speed}` });
  if (share.altitude !== null) {
    const altitudeAccuracy = formatAccuracy(share.altitudeAccuracy);
    rows.push({
      icon: 'trending-up',
      text: `Altitude ${Math.round(share.altitude)} m${altitudeAccuracy ? ` ${altitudeAccuracy}` : ''}`,
    });
  }

  return (
    <View style={styles.rows}>
      {rows.map((r) => (
        <View key={r.icon} style={styles.row}>
          <Ionicons name={r.icon} size={15} color={r.color ?? c.textMuted} style={styles.icon} />
          <Text style={[styles.text, { color: r.color ?? c.text }]}>{r.text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  icon: { marginTop: 2 },
  text: { fontSize: 14, lineHeight: 19, flexShrink: 1 },
});
