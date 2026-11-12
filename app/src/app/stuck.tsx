import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { PrimaryButton } from '@/join/components/ui';
import { stopSharingForSignOut } from '@/locate/sharer';
import { usePalette } from '@/theme/useTheme';

// Where someone lands when routing has gone wrong. When the root layout withholds the open
// screen, Expo Router falls back to an unguarded one, and `join` sends anyone without a
// token here. The way out is to start again from `/`, or to log out.
export default function Stuck() {
  const c = usePalette();
  const { status, logout } = useAuth();
  const [busy, setBusy] = useState(false);

  if (status === 'loading') return null;
  if (status === 'signedOut') return <Redirect href="/sign-in" />;

  const logOut = async () => {
    setBusy(true);
    try {
      await stopSharingForSignOut();
      await logout();
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]}>
      <View style={styles.content}>
        <Text style={[styles.title, { color: c.text }]}>Tally got lost</Text>
        <Text style={[styles.text, { color: c.textMuted }]}>
          Tally tried to open a screen it couldn’t show you. If you followed a join link, it was incomplete: scan the QR
          code your unit’s admin shows you again.
        </Text>
        <Text style={[styles.text, { color: c.textMuted }]}>
          Otherwise this is a bug in Tally, not something you did. Try again, and if you end up back here, log out and
          sign in again.
        </Text>
      </View>
      <View style={styles.footer}>
        <PrimaryButton title="Try again" onPress={() => router.replace('/')} disabled={busy} />
        <Pressable
          onPress={() => void logOut()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          hitSlop={8}
          style={styles.logOut}
        >
          <Text style={{ color: c.danger, fontSize: 17, fontWeight: '600' }}>Log out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  content: { flex: 1, justifyContent: 'center', gap: 16 },
  title: { fontSize: 28, fontWeight: '800' },
  text: { fontSize: 16 },
  footer: { gap: 16 },
  logOut: { alignSelf: 'center' },
});
