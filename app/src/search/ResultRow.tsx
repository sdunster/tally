import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/apps/AppIcon';
import { findApp } from '@/apps/registry';
import type { Palette } from '@/theme/colors';

import type { SearchResult } from './db';
import { resultDetail, SECTIONS } from './results';

const ICONS = new Map(SECTIONS.map(({ type, app }) => [type, findApp(app)]));

// A record that was found: its app's icon, its title, what it is and whose, and the part of
// its text that matched. `unit` is left out when there's only one.
export const ResultRow = memo(function ResultRow({
  result,
  unit,
  onPress,
  c,
}: {
  result: SearchResult;
  unit?: string;
  onPress: (result: SearchResult) => void;
  c: Palette;
}) {
  const app = ICONS.get(result.type);
  const detail = [...resultDetail(result), unit].filter(Boolean).join('  ·  ');
  return (
    <Pressable
      onPress={() => onPress(result)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      {app ? <AppIcon app={app} size={36} /> : null}
      <View style={styles.text}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {result.title}
        </Text>
        {detail ? (
          <Text style={[styles.detail, { color: c.textMuted }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
        {result.excerpt ? (
          <Text style={[styles.detail, { color: c.textMuted }]} numberOfLines={2}>
            {result.excerpt.map((part, i) => (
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
