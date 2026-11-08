import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { WhosHere } from '@/signin/components/WhosHere';
import { showError } from '@/tasks/confirm';
import { useSignInContext } from '@/signin/SignInContext';
import { FORGOT_AFTER_SECONDS, formatClock, formatSince, nowSeconds } from '@/signin/time';
import { useNow } from '@/signin/useNow';
import { usePalette } from '@/theme/useTheme';

export default function SignIn() {
  const c = usePalette();
  const { api, units, primaryUnitId, locationId, status, error, refresh, setOpenPeriod, setDraft } = useSignInContext();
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

  // Refresh "Who's here" every minute while the tab is shown and the app is active.
  useEffect(() => {
    if (!focused) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      timer ??= setInterval(refresh, 60_000);
    };
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (state) => (state === 'active' ? start() : stop()));
    return () => {
      stop();
      sub.remove();
    };
  }, [focused, refresh]);

  const open = status?.openPeriod ?? null;
  const whosHere = status?.whosHere ?? [];
  // One timer for the sign-in timer and every row of the list.
  const now = useNow(!!open || whosHere.length > 0);

  const pullRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  const signIn = async () => {
    setBusy(true);
    try {
      setOpenPeriod(await api.signIn(locationId ?? null));
      // Brings the member's own row into "Who's here".
      refresh();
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

  // Only members who can use more than one unit get a choice.
  const several = (units?.length ?? 0) > 1;
  const unitName = (id: string) => units?.find((u) => u.id === id)?.name;
  const chosenName = status?.location.name ?? unitName(locationId ?? primaryUnitId ?? '') ?? '';
  const picker = several ? (
    <Pressable
      onPress={() => router.push('/signin-select')}
      accessibilityRole="button"
      accessibilityLabel={`Signing in at ${chosenName}. Change unit`}
      style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name="location" size={18} color={c.accent} />
      <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
        {chosenName}
      </Text>
      <Ionicons name="chevron-down" size={18} color={c.textMuted} />
    </Pressable>
  ) : null;

  if (status === undefined) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {/* Lets a member whose chosen unit won't load go back to another. */}
        {error && picker ? <View style={styles.pickerAlone}>{picker}</View> : null}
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
      {status ? picker : null}
      {error ? <Text style={[styles.banner, { color: c.danger }]}>{error}</Text> : null}
      {status === null ? (
        <View style={styles.main}>
          <Ionicons name="link-outline" size={48} color={c.textMuted} />
          <Text style={[styles.title, { color: c.text }]}>No member linked</Text>
          <Text style={[styles.message, { color: c.textMuted }]}>
            Your account isn’t linked to a member yet — ask your SESLogin administrator.
          </Text>
        </View>
      ) : open ? (
        <View style={styles.main}>
          <Text style={[styles.message, { color: c.textMuted }]}>
            Signed in at {status.location.name} since{'\n'}
            <Text style={styles.since}>{formatSince(open.startTime)}</Text>
          </Text>
          <Text
            style={[styles.timer, { color: c.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityRole="timer"
            accessibilityLabel={`Signed in for ${formatClock(now - open.startTime)}`}
          >
            {formatClock(now - open.startTime)}
          </Text>
          <BigButton label="Sign out" icon="log-out-outline" onPress={signOut} busy={busy} color={c.danger} />
        </View>
      ) : (
        <View style={styles.main}>
          <Ionicons name="location-outline" size={40} color={c.accent} />
          <Text style={[styles.title, { color: c.text }]}>{status.location.name}</Text>
          <Text style={[styles.message, { color: c.textMuted }]}>
            Hi {status.person.firstName}. Sign in when you arrive, just like on the kiosk.
          </Text>
          <BigButton label="Sign in" icon="log-in-outline" onPress={signIn} busy={busy} color={c.accent} />
        </View>
      )}
      {status ? <WhosHere entries={whosHere} unit={status.location.name} now={now} /> : null}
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
  content: { padding: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  // Sits at the top, with "Who's here" straight after it.
  main: { alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 24 },
  banner: { textAlign: 'center', fontSize: 14, marginBottom: 8 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, marginBottom: 8 },
  pickerAlone: { alignSelf: 'stretch' },
  pickerTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: '600', textAlign: 'center' },
  message: { fontSize: 16, textAlign: 'center' },
  since: { fontWeight: '700' },
  timer: { fontSize: 56, fontWeight: '300', fontVariant: ['tabular-nums'] },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    alignSelf: 'stretch',
    minHeight: 72,
    borderRadius: 18,
    marginTop: 8,
  },
  buttonText: { color: '#FFFFFF', fontSize: 24, fontWeight: '700' },
});
