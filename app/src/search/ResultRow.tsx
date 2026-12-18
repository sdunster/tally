import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/apps/AppIcon';
import { findApp } from '@/apps/registry';
import type { Palette } from '@/theme/colors';

import type { Excerpt } from './db';

// Something that was found: its app's icon, its title, what it is and whose, and the part
// of its text that matched.
export const ResultRow = memo(function ResultRow({
  app: appId,
  title,
  detail,
  excerpt,
  onPress,
  c,
}: {
  // The app whose icon it has.
  app: string;
  title: string;
  detail: string[];
  excerpt: Excerpt | null;
  onPress: () => void;
  c: Palette;
}) {
  const app = findApp(appId);
  const line = detail.filter(Boolean).join('  ·  ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      {app ? <AppIcon app={app} size={36} /> : null}
      <View style={styles.text}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {title}
        </Text>
        {line ? (
          <Text style={[styles.detail, { color: c.textMuted }]} numberOfLines={1}>
            {line}
          </Text>
        ) : null}
        {excerpt ? (
          <Text style={[styles.detail, { color: c.textMuted }]} numberOfLines={2}>
            {excerpt.map((part, i) => (
              <Text key={i} style={part.match ? { color: c.text, fontWeight: '600' } : undefined}>
                {part.text}
              </Text>
            ))}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 10 },
  text: { flex: 1 },
  title: { fontSize: 16, fontWeight: '600' },
  detail: { fontSize: 13, marginTop: 2 },
});
