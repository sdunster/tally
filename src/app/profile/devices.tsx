import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { stopSharingForSignOut } from '@/locate/sharer';
import { useSignInsApi } from '@/signins/api';
import { signInDetail, type SignIn } from '@/signins/types';
import { confirm, showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

// The devices the member is signed in to Tally on, this one first, each of which can be
// signed out from here. Opened from Profile.
export default function Devices() {
  const c = usePalette();
  const api = useSignInsApi();
  const { logout } = useAuth();
  const [signIns, setSignIns] = useState<SignIn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

  const showResult = useCallback((loading: Promise<SignIn[]>) => {
    return loading.then(
      (list) => {
        setSignIns(list);
        setError(null);
      },
      (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load your devices.'),
    );
  }, []);
  const load = useCallback(() => showResult(api.list()), [api, showResult]);

  useEffect(() => {
    void showResult(api.list());
  }, [api, showResult]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // Signing this device out is logging out: stop any location share while the token
  // still works, then revoke and forget the session.
  const signOutHere = async () => {
    await stopSharingForSignOut();
    await logout();
  };

  const signOut = (s: SignIn) =>
    confirm(
      s.isCurrent ? 'Log out of Tally on this device?' : 'Sign out this device?',
      s.isCurrent ? undefined : 'It will need to sign in to Tally again.',
      s.isCurrent ? 'Log out' : 'Sign out',
      async () => {
        if (s.isCurrent) return void signOutHere();
        setBusy(true);
        try {
          await api.revoke(s.id);
        } catch (e) {
          showError('Couldn’t sign out the device', e);
        } finally {
          setBusy(false);
          void load();
        }
      },
      true,
    );

  const others = signIns?.filter((s) => !s.isCurrent) ?? [];

  const signOutOthers = () =>
    confirm(
      others.length === 1 ? 'Sign out your other device?' : `Sign out your ${others.length} other devices?`,
      'They will need to sign in to Tally again. This device stays signed in.',
      'Sign out',
      async () => {
        setBusy(true);
        const results = await Promise.allSettled(others.map((s) => api.revoke(s.id)));
        setBusy(false);
        const failed = results.find((r) => r.status === 'rejected');
        if (failed) showError('Couldn’t sign out every device', failed.reason);
        void load();
      },
      true,
    );

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {signIns === null && !error ? <ActivityIndicator color={c.accent} style={styles.loading} /> : null}

      {error && signIns === null ? (
        <View style={styles.center}>
          <Text style={[styles.hint, { color: c.textMuted }]}>{error}</Text>
          <Pressable onPress={() => void load()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {signIns ? (
        <View style={styles.section}>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {signIns.map((s, i) => (
              <View
                key={s.id}
                style={[
                  styles.row,
                  i < signIns.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                <Ionicons
                  name={s.isCurrent ? 'phone-portrait' : 'phone-portrait-outline'}
                  size={22}
                  color={s.isCurrent ? c.accent : c.textMuted}
                />
                <View style={styles.rowText}>
                  <Text style={[styles.title, { color: c.text }]}>
                    {s.isCurrent ? `${s.clientName} on this device` : s.clientName}
                  </Text>
                  <Text style={[styles.detail, { color: c.textMuted }]}>{signInDetail(s)}</Text>
                </View>
                <Pressable
                  onPress={() => signOut(s)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={s.isCurrent ? 'Log out of this device' : `Sign out, ${signInDetail(s)}`}
                  hitSlop={8}
                >
                  <Text style={[styles.action, { color: busy ? c.textMuted : c.danger }]}>
                    {s.isCurrent ? 'Log out' : 'Sign out'}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Each time you sign in to Tally on a device, it shows here until it signs out. A device you don’t use for 30
            days signs out by itself.
          </Text>
        </View>
      ) : null}

      {others.length > 0 ? (
        <View style={[styles.group, { backgroundColor: c.surface }]}>
          <Pressable
            onPress={signOutOthers}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.title, { color: busy ? c.textMuted : c.danger }]}>Sign out all other devices</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 20 },
  loading: { marginTop: 24 },
  center: { alignItems: 'center', gap: 12, paddingTop: 24 },
  section: { gap: 6 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  rowText: { flex: 1, gap: 2 },
  title: { fontSize: 16 },
  detail: { fontSize: 13 },
  action: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 13, marginHorizontal: 12 },
});
