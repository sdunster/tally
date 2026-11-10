import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { assetThumbSource } from '@/photos/images';
import type { Palette } from '@/theme/colors';
import type { Asset } from '@/uploads/types';

import { openAttachedPhotos } from '../viewer';

const SIZE = 96;

// A row of a task's, equipment's or pin's photos; tapping one opens the viewer. `inset` pads it
// for a card of its own; without, it lines up with what's around it.
export function PhotoGallery({
  assets,
  c,
  size = SIZE,
  inset = true,
}: {
  assets: Asset[];
  c: Palette;
  size?: number;
  inset?: boolean;
}) {
  if (assets.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, inset && styles.inset]}
    >
      {assets.map((asset, i) => {
        const source = assetThumbSource(asset);
        return (
          <Pressable
            key={asset.id}
            onPress={() => openAttachedPhotos(assets, i)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Photo ${i + 1} of ${assets.length}`}
            style={({ pressed }) => [
              styles.thumb,
              { width: size, height: size, backgroundColor: c.surfaceAlt, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8 },
  inset: { padding: 12 },
  thumb: { borderRadius: 8, overflow: 'hidden' },
});
