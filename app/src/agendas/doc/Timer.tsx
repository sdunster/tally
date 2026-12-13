import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import type { Palette } from '@/theme/colors';

import { timerText } from '../run';

const now = () => Math.floor(Date.now() / 1000);

// How long the meeting has been going, in the header. It counts by itself, so nothing else
// is drawn again every second.
export function Timer({ startedAt, c }: { startedAt: number; c: Palette }) {
  const [at, setAt] = useState(now);
  useEffect(() => {
    const timer = setInterval(() => setAt(now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const text = timerText(startedAt, at);
  return (
    <Text
      style={[styles.timer, { color: c.text }]}
      accessibilityRole="timer"
      accessibilityLabel={`The meeting has been going for ${text}`}
    >
      {text}
    </Text>
  );
}

// Keeps the screen on while it is mounted: the phone is being read from and written on.
export function StayAwake() {
  useKeepAwake('meeting');
  return null;
}

const styles = StyleSheet.create({
  timer: { fontSize: 17, fontWeight: '500', fontVariant: ['tabular-nums'], paddingHorizontal: 8 },
});
