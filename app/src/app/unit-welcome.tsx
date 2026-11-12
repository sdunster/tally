import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import type { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/join/components/ui';
import { usePalette } from '@/theme/useTheme';

// Shown over the app once someone who already had a unit makes or joins another: with more
// than one, each tool shows one unit at a time, so it says how to switch between them.
export default function UnitWelcome() {
  const c = usePalette();
  const { name } = useLocalSearchParams<{ name?: string }>();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['bottom']}>
      <View style={styles.content}>
        <Text style={[styles.title, { color: c.text }]}>
          {name ? `Welcome to ${name}` : 'Welcome to your new unit'}
        </Text>
        <Text style={[styles.text, { color: c.textMuted }]}>You now belong to more than one unit.</Text>
        <Tip
          icon="chevron-down-circle"
          text="To switch units, tap the unit’s name in the menu at the top of each tool, such as Tasks or Notes."
        />
        <Tip
          icon="options"
          text="To choose which units every tool shows, open Profile with your picture at the top right, then Units."
        />
      </View>
      <PrimaryButton title="Got it" onPress={() => router.back()} />
    </SafeAreaView>
  );
}

function Tip({ icon, text }: { icon: ComponentProps<typeof Ionicons>['name']; text: string }) {
  const c = usePalette();
  return (
    <View style={styles.tip}>
      <Ionicons name={icon} size={24} color={c.accent} />
      <Text style={[styles.text, styles.tipText, { color: c.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  content: { flex: 1, gap: 20, paddingTop: 24 },
  title: { fontSize: 28, fontWeight: '800' },
  text: { fontSize: 16 },
  tip: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  tipText: { flex: 1 },
});
