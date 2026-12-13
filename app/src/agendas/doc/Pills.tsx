import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { assetThumbSource } from '@/photos/images';
import type { Palette } from '@/theme/colors';

import { kindLabel, rowKey, type LinkRow } from '../links';

export const KIND_ICON: Record<LinkRow['kind'], ComponentProps<typeof Ionicons>['name']> = {
  event: 'calendar-outline',
  reservation: 'bookmark-outline',
  task: 'checkbox-outline',
  role: 'call-outline',
  equipment: 'construct-outline',
  document: 'folder-open-outline',
  note: 'document-text-outline',
  photo: 'image-outline',
};

// What is on an item: a pill for each thing, then its photos. Tapping one says what can be
// done with it.
export function Pills({ rows, onPress, c }: { rows: LinkRow[]; onPress: (row: LinkRow) => void; c: Palette }) {
  const pills = rows.filter((r) => r.kind !== 'photo');
  const photos = rows.filter((r) => r.kind === 'photo');
  return (
    <>
      {pills.length > 0 ? (
        <View style={styles.wrap}>
          {pills.map((row) => (
            <Pressable
              key={rowKey(row.kind, row.id)}
              onPress={() => onPress(row)}
              accessibilityRole="button"
              accessibilityLabel={[`${kindLabel(row.kind)}: ${row.title}`, row.detail].filter(Boolean).join(', ')}
              accessibilityHint="Shows what you can do with it"
              hitSlop={4}
              style={({ pressed }) => [
                styles.pill,
                { borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : c.surface },
              ]}
            >
              <Ionicons
                name={row.kind === 'task' && row.done ? 'checkbox' : KIND_ICON[row.kind]}
                size={16}
                color={row.done ? c.success : c.textMuted}
              />
              <Text
                style={[styles.title, { color: row.done ? c.textMuted : c.text }, row.done && styles.done]}
                numberOfLines={1}
              >
                {row.title}
              </Text>
              {row.short ? (
                <Text style={[styles.short, { color: c.textMuted }]} numberOfLines={1}>
                  {row.short}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {photos.length > 0 ? (
        <View style={styles.wrap}>
          {photos.map((row, i) => {
            const source = row.asset && assetThumbSource(row.asset);
            return (
              <Pressable
                key={row.id}
                onPress={() => onPress(row)}
                accessibilityRole="imagebutton"
                accessibilityLabel={`Photo ${i + 1} of ${photos.length}`}
                accessibilityHint="Shows what you can do with it"
                style={({ pressed }) => [styles.photo, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.7 : 1 }]}
              >
                {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    minHeight: 34,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 15, flexShrink: 1 },
  done: { textDecorationLine: 'line-through' },
  // Gives way to the title, but not to nothing.
  short: { fontSize: 13, flexShrink: 0, maxWidth: 150 },
  photo: { width: 72, height: 72, borderRadius: 8, overflow: 'hidden' },
});
