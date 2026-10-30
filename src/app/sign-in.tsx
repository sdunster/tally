import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { TallyLogo } from '@/components/TallyLogo';
import { openPrivacyPolicy } from '@/legal';
import { usePalette } from '@/theme/useTheme';

export default function SignIn() {
  const c = usePalette();
  const { login, busy, error } = useAuth();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]}>
      <View style={styles.hero}>
        <TallyLogo size={128} />
        <Text style={[styles.title, { color: c.text }]}>Tally</Text>
        <Text style={[styles.subtitle, { color: c.textMuted }]}>Login to get started</Text>
      </View>

      <View style={styles.footer}>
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
});
