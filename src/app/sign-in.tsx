import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { ENVIRONMENTS } from '@/auth/environment';
import { TallyLogo } from '@/components/TallyLogo';
import { openPrivacyPolicy } from '@/legal';
import { usePalette } from '@/theme/useTheme';

export default function SignIn() {
  const c = usePalette();
  const { login, busy, error, environment, setEnvironment, canPickEnvironment } = useAuth();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]}>
      <View style={styles.hero}>
        <TallyLogo size={128} />
        <Text style={[styles.title, { color: c.text }]}>Tally</Text>
        <Text style={[styles.subtitle, { color: c.textMuted }]}>Login to get started</Text>
      </View>

      <View style={styles.footer}>
        {canPickEnvironment ? (
          <View style={styles.environments}>
            <Text style={[styles.environmentsLabel, { color: c.textMuted }]}>Environment</Text>
            <View style={[styles.segments, { backgroundColor: c.surface }]} accessibilityRole="radiogroup">
              {ENVIRONMENTS.map((e) => {
                const selected = e.id === environment.id;
                return (
                  <Pressable
                    key={e.id}
                    onPress={() => setEnvironment(e)}
                    disabled={busy}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, disabled: busy }}
                    style={[styles.segment, selected && { backgroundColor: c.accent }]}
                  >
                    <Text style={[styles.segmentText, { color: selected ? c.accentText : c.text }]}>{e.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.environmentsLabel, { color: c.textMuted }]}>{new URL(environment.issuer).host}</Text>
          </View>
        ) : null}
        {error ? (
          <Text style={[styles.error, { color: c.danger }]} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Pressable
          onPress={login}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: c.accent, opacity: pressed || busy ? 0.7 : 1 }]}
        >
          {busy ? (
            <ActivityIndicator color={c.accentText} />
          ) : (
            <Text style={[styles.buttonText, { color: c.accentText }]}>Sign in via SES email code</Text>
          )}
        </Pressable>
        <Pressable onPress={openPrivacyPolicy} accessibilityRole="link" hitSlop={8}>
          {({ pressed }) => (
            <Text style={[styles.link, { color: c.textMuted, opacity: pressed ? 0.6 : 1 }]}>Privacy Policy</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 24 },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  title: { fontSize: 44, fontWeight: '800', marginTop: 16, letterSpacing: 0.5 },
  subtitle: { fontSize: 17 },
  footer: { paddingBottom: 24, gap: 12 },
  error: { textAlign: 'center', fontSize: 14 },
  button: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 17, fontWeight: '600' },
  link: { textAlign: 'center', fontSize: 14 },
  environments: { gap: 6, marginBottom: 8 },
  environmentsLabel: { textAlign: 'center', fontSize: 13 },
  segments: { flexDirection: 'row', borderRadius: 10, padding: 3 },
  segment: { flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14, fontWeight: '600' },
});
