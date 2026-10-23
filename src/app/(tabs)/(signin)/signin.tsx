import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { showError } from '@/tasks/confirm';
import { useSignInContext } from '@/signin/SignInContext';
import { FORGOT_AFTER_SECONDS, formatClock, formatSince, nowSeconds } from '@/signin/time';
import { useNow } from '@/signin/useNow';
import { usePalette } from '@/theme/useTheme';

export default function SignIn() {
  const c = usePalette();
  const { api, status, error, refresh, setOpenPeriod, setDraft } = useSignInContext();
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);

  // Check again whenever the tab is shown, and whenever the app comes back to the
  // foreground while it is.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      refresh();
      return () => setFocused(false);
    }, [refresh]),
  );
  useEffect(() => {
    if (!focused) return;
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => sub.remove();
  }, [focused, refresh]);

  const open = status?.openPeriod ?? null;
  const now = useNow(!!open);

  const pullRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  const signIn = async () => {
    setBusy(true);
    try {
      setOpenPeriod(await api.signIn());
    } catch (e) {
      showError('Couldn’t sign in', e);
    } finally {
      setBusy(false);
    }
  };

  const signOut = () => {
    if (!open) return;
    const end = nowSeconds();
    setDraft({ period: open, startTime: open.startTime, endTime: end, category: null });
    // As on the kiosk: an entry left open this long was probably forgotten.
    router.push(end - open.startTime > FORGOT_AFTER_SECONDS ? '/signout-forgot' : '/signout-category');
  };

  const header = <Stack.Screen options={{ title: 'Sign in' }} />;

  if (status === undefined) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {error ? (
          <>
            <Text style={[styles.message, { color: c.danger }]}>{error}</Text>
            <Pressable onPress={refresh} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pullRefresh} />}
    >
      {header}
      {error ? <Text style={[styles.banner, { color: c.danger }]}>{error}</Text> : null}
      {status === null ? (
        <View style={styles.center}>
          <Ionicons name="link-outline" size={48} color={c.textMuted} />
          <Text style={[styles.title, { color: c.text }]}>No member linked</Text>
          <Text style={[styles.message, { color: c.textMuted }]}>
            Your account isn’t linked to a member yet — ask your SESLogin administrator.
          </Text>
        </View>
      ) : open ? (
        <View style={styles.center}>
          <Text style={[styles.message, { color: c.textMuted }]}>
            Signed in at {status.location.name} since {formatSince(open.startTime)}
          </Text>
          <Text
            style={[styles.timer, { color: c.text }]}
            accessibilityRole="timer"
            accessibilityLabel={`Signed in for ${formatClock(now - open.startTime)}`}
          >
            {formatClock(now - open.startTime)}
          </Text>
          <BigButton label="Sign out" icon="log-out-outline" onPress={signOut} busy={busy} color={c.danger} />
        </View>
      ) : (
        <View style={styles.center}>
          <Ionicons name="location-outline" size={40} color={c.accent} />
          <Text style={[styles.title, { color: c.text }]}>{status.location.name}</Text>
          <Text style={[styles.message, { color: c.textMuted }]}>
            Hi {status.person.firstName}. Sign in when you arrive, just like on the kiosk.
          </Text>
          <BigButton label="Sign in" icon="log-in-outline" onPress={signIn} busy={busy} color={c.accent} />
        </View>
      )}
    </ScrollView>
  );
}

function BigButton({
  label,
  icon,
  onPress,
  busy,
  color,
}: {
  label: string;
  icon: 'log-in-outline' | 'log-out-outline';
  onPress: () => void;
  busy: boolean;
  color: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.button, { backgroundColor: color, opacity: pressed || busy ? 0.7 : 1 }]}
    >
      {busy ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <>
          <Ionicons name={icon} size={28} color="#FFFFFF" />
          <Text style={styles.buttonText}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  banner: { textAlign: 'center', fontSize: 14, marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '600', textAlign: 'center' },
  message: { fontSize: 16, textAlign: 'center' },
  timer: { fontSize: 56, fontWeight: '300', fontVariant: ['tabular-nums'] },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    alignSelf: 'stretch',
    minHeight: 72,
    borderRadius: 18,
    marginTop: 16,
  },
  buttonText: { color: '#FFFFFF', fontSize: 24, fontWeight: '700' },
});
