import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSignInContext } from '@/signin/SignInContext';
import { usePalette } from '@/theme/useTheme';

// Asked when the entry has been open for more than 12 hours.
export default function SignOutForgot() {
  const c = usePalette();
  const { draft, setDraft } = useSignInContext();

  if (!draft) return null;

  const answer = (forgot: boolean) => {
    // Forgot: assume an hour. A long entry really is that long, so it ends now.
    setDraft({ ...draft, endTime: forgot ? draft.startTime + 60 * 60 : draft.endTime });
    router.replace('/signout-category');
  };

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      <Text style={[styles.title, { color: c.text }]}>Did you forget to sign out?</Text>
      <Text style={[styles.message, { color: c.textMuted }]}>
        You’ve been signed in for more than 12 hours.
      </Text>
      <Pressable
        onPress={() => answer(true)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, { backgroundColor: c.accent, opacity: pressed ? 0.7 : 1 }]}
      >
        <Text style={[styles.buttonText, { color: c.accentText }]}>Yeah, I forgot</Text>
      </Pressable>
      <Pressable
        onPress={() => answer(false)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}
      >
        <Text style={[styles.buttonText, { color: c.text }]}>No, this is a long entry</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', gap: 16 },
  title: { fontSize: 24, fontWeight: '600', textAlign: 'center' },
  message: { fontSize: 16, textAlign: 'center', marginBottom: 8 },
  button: { alignItems: 'center', justifyContent: 'center', minHeight: 60, borderRadius: 16 },
  buttonText: { fontSize: 18, fontWeight: '600' },
});
