import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { expiryText, needsNewCode } from '@/join/countdown';
import { useMembersApi } from '@/members/hooks';
import type { JoinCode } from '@/members/types';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';
import { QrCode } from '@/wifi/QrCode';

// Wait this long before asking again after a failure.
const RETRY_MS = 10_000;

// A unit's join QR code, full screen. Each code works for 30 minutes, so a screenshot soon
// stops working; while this is open a new one is fetched ahead of the old one running out.
export default function JoinCodeScreen() {
  const c = usePalette();
  const api = useMembersApi();
  const { locationId } = useLocalSearchParams<{ locationId: string }>();
  const { units } = useUnits();
  const unitName = units?.find((u) => u.id === locationId)?.name ?? 'Unit';
  const [code, setCode] = useState<JoinCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const fetching = useRef(false);
  const retryAt = useRef(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchCode = useCallback(async () => {
    fetching.current = true;
    try {
      setCode(await api.createJoinCode(locationId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t make a code');
      retryAt.current = Date.now() + RETRY_MS;
    } finally {
      fetching.current = false;
    }
  }, [api, locationId]);

  // The first code, and a new one two minutes before the current one runs out. The old one
  // stays on screen until the new one arrives.
  const expiresAt = code?.expiresAt ?? null;
  useEffect(() => {
    if (!fetching.current && now >= retryAt.current && needsNewCode(expiresAt, now)) void fetchCode();
  }, [now, expiresAt, fetchCode]);

  const live = code !== null && now < code.expiresAt * 1000;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Stack.Screen options={{ title: unitName }} />
      <Text style={[styles.title, { color: c.text }]}>{unitName}</Text>
      <Text style={[styles.hint, { color: c.textMuted }]}>
        Scan with the Tally app or your phone’s camera to join {unitName}.
      </Text>
      <View style={styles.qr}>
        {code && live ? <QrCode value={code.url} size={280} /> : <ActivityIndicator color={c.accent} />}
      </View>
      {code ? <Text style={[styles.countdown, { color: c.text }]}>{expiryText(code.expiresAt, now)}</Text> : null}
      {error ? (
        <Text style={[styles.hint, { color: c.danger }]} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {code ? (
        <Pressable
          onPress={() => void Share.share({ message: code.url })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.share, { backgroundColor: c.accent, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.shareText, { color: c.accentText }]}>Share link</Text>
        </Pressable>
      ) : null}
      <Text style={[styles.hint, { color: c.textMuted }]}>
        The code works for 30 minutes and anyone who scans it joins as a member. Keep this screen open to keep it fresh.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  title: { fontSize: 26, fontWeight: '800', textAlign: 'center' },
  hint: { fontSize: 14, textAlign: 'center' },
  qr: { width: 280, height: 280, alignItems: 'center', justifyContent: 'center' },
  countdown: { fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  share: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  shareText: { fontSize: 17, fontWeight: '600' },
});
