import * as Linking from 'expo-linking';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { expiryText, secondsLeft } from '@/join/countdown';
import { NameForm } from '@/join/components/NameForm';
import { PrimaryButton } from '@/join/components/ui';
import { useJoinApi } from '@/join/hooks';
import { useLeaveForApp } from '@/join/navigation';
import { pendingJoin, reloadUntilUnit } from '@/join/onboarding';
import { tokenFromParams } from '@/join/token';
import type { JoinCodePreview } from '@/join/types';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// A unit's join code, opened from its QR code: the web link (`https://tally.sdunster.com/join#…`,
// which the app opens through universal links), `tally://join?token=…`, or a scan from the
// onboarding screens. Signed out, the code is remembered while they sign in; signed in, it
// is previewed and joined on confirmation. Reached with or without being signed in.
export default function Join() {
  const { status } = useAuth();
  const params = useLocalSearchParams<{ token?: string }>();
  // Search params never include the URL's fragment, where the web link keeps the token.
  const token = tokenFromParams(params.token, Linking.useLinkingURL());

  if (status === 'loading') return null;
  if (status === 'signedOut') {
    // Signed out with no token (a bare `tally://join`): sign-in is where they belong.
    if (token) pendingJoin.set(token);
    return <Redirect href="/sign-in" />;
  }
  // No token is usually not a join link at all: Expo Router falls back to this screen, one of
  // the few unguarded ones, when a bug leaves the open screen withheld.
  if (!token) return <Redirect href="/stuck" />;
  return <ConfirmJoin token={token} />;
}

function close() {
  if (router.canGoBack()) router.back();
  // The root layout sends someone in no unit on to onboarding.
  else router.replace('/');
}

function Message({ text }: { text: string }) {
  const c = usePalette();
  return (
    <View style={[styles.center, { backgroundColor: c.background }]}>
      <Text style={[styles.text, { color: c.text }]}>{text}</Text>
      <Pressable onPress={close} accessibilityRole="button" hitSlop={8}>
        <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Close</Text>
      </Pressable>
    </View>
  );
}

function ConfirmJoin({ token }: { token: string }) {
  const c = usePalette();
  const api = useJoinApi();
  const { onboarding } = useAuth();
  const { units, reloadCount } = useUnits();
  // Whether they already had units, so joining closes back to the app; joining a first unit
  // leaves onboarding, which the root layout does.
  const [adding] = useState(() => units !== null && units.length > 0);
  const leave = useLeaveForApp(adding);
  // `undefined` while loading; null for a code that is unknown or has expired.
  const [preview, setPreview] = useState<JoinCodePreview | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Signed in now, so the remembered code has done its job.
  useEffect(() => {
    pendingJoin.set(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.joinCodePreview(token).then(
      (p) => !cancelled && setPreview(p),
      (e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Couldn’t check the code');
        setPreview(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, token]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (preview === undefined) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }
  if (preview === null) {
    return (
      <Message
        text={
          error ??
          'This join code has expired or isn’t valid. Ask your unit’s admin to show the QR code again, then scan it.'
        }
      />
    );
  }

  // Someone new to the organisation gives their name first: the code needs a person there.
  const entry = onboarding.find((o) => o.instance.name === preview.instanceName);
  if (entry && !entry.person) {
    return (
      <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
        <NameForm instanceId={entry.instance.id} instanceName={entry.instance.name} onDone={() => {}} />
      </ScrollView>
    );
  }

  const expired = secondsLeft(preview.expiresAt, now) === 0;
  const join = async () => {
    setBusy(true);
    try {
      await api.joinWithCode(token);
      await reloadUntilUnit(reloadCount);
      leave(preview.locationName);
    } catch (e) {
      showError('Couldn’t join the unit', e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={[styles.title, { color: c.text }]}>Join {preview.locationName}?</Text>
      <Text style={[styles.text, { color: c.textMuted }]}>
        {preview.instanceName}. You’ll join as a member and can use the unit’s tasks, notes, equipment and more.
      </Text>
      <Text style={[styles.text, { color: expired ? c.danger : c.textMuted }]}>
        {expiryText(preview.expiresAt, now)}
      </Text>
      {expired ? (
        <Text style={[styles.text, { color: c.textMuted }]}>Ask the unit’s admin to show the QR code again.</Text>
      ) : null}
      <PrimaryButton title="Join unit" onPress={() => void join()} busy={busy} disabled={expired} />
      <Pressable onPress={close} accessibilityRole="button" hitSlop={8} style={styles.cancel}>
        <Text style={{ color: c.accent, fontSize: 17 }}>Not now</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  content: { padding: 24, gap: 16, paddingTop: 48 },
  title: { fontSize: 28, fontWeight: '800' },
  text: { fontSize: 16 },
  cancel: { alignSelf: 'center', marginTop: 4 },
});
