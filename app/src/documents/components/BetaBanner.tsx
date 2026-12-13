import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

// The text at the top of Documents while it's in beta: what it is, and what happens to Notes.
export const BETA_TITLE = 'Documents is the new version of Notes.';
export const BETA_BODY =
  'It holds your unit’s notes and PDFs together, and you can link either to tasks, equipment and more. ' +
  'Anything you add here is kept, and Notes still works as usual. Later, all your unit’s notes will move here automatically, ' +
  'so there’s no need to copy them across.';

export function BetaBanner({ c }: { c: Palette }) {
  return (
    <View style={[styles.banner, { backgroundColor: c.surface, borderColor: c.accent }]} accessibilityRole="summary">
      <Ionicons name="folder-open" size={20} color={c.accent} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.title, { color: c.text }]}>{BETA_TITLE}</Text>
        <Text style={[styles.body, { color: c.textMuted }]}>{BETA_BODY}</Text>
      </View>
    </View>
  );
}

// A small "BETA" tag, beside the app's name.
export function BetaBadge({ c }: { c: Palette }) {
  return (
    <View style={[styles.badge, { backgroundColor: c.accent }]} accessibilityLabel="Beta">
      <Text style={[styles.badgeText, { color: c.accentText }]}>BETA</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderLeftWidth: 3 },
  title: { fontSize: 15, fontWeight: '600' },
  body: { fontSize: 14, lineHeight: 19 },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, alignSelf: 'center' },
  badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
});
