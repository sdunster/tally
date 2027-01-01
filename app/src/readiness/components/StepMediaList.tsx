import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { resolveApiUrl } from '@/uploads/url';

import type { StepMedia } from '../types';

// A step's photos and videos, one under another at the screen's width.
export function StepMediaList({ media }: { media: StepMedia[] }) {
  const [open, setOpen] = useState<StepMedia | null>(null);
  return (
    <>
      {media.map((m) => {
        const aspectRatio = m.width && m.height ? Math.max(0.75, m.width / m.height) : 4 / 3;
        const url = resolveApiUrl(m.videoUrl);
        if (url) return <StepVideo key={m.id} url={url} style={{ aspectRatio }} />;
        const uri = resolveApiUrl(m.imageUrl);
        return uri ? (
          <Pressable key={m.id} onPress={() => setOpen(m)} accessibilityRole="imagebutton" accessibilityLabel="Photo">
            {/* The link's signature changes daily, so the cache goes by the asset. */}
            <Image
              source={{ uri, cacheKey: `${m.id}:display` }}
              style={[styles.media, { aspectRatio }]}
              contentFit="contain"
            />
          </Pressable>
        ) : null;
      })}
      <FullPhoto media={open} onClose={() => setOpen(null)} />
    </>
  );
}

function StepVideo({ url, style }: { url: string; style: { aspectRatio: number } }) {
  const player = useVideoPlayer(url);
  return <VideoView player={player} style={[styles.media, style]} contentFit="contain" nativeControls />;
}

function FullPhoto({ media, onClose }: { media: StepMedia | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const uri = resolveApiUrl(media?.fullUrl);
  return (
    <Modal visible={media !== null} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.full}>
        {uri ? (
          <ScrollView maximumZoomScale={4} centerContent contentContainerStyle={{ width, height }}>
            <Image source={{ uri, cacheKey: `${media?.id}:full` }} style={{ width, height }} contentFit="contain" />
          </ScrollView>
        ) : null}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={12}
          style={[styles.close, { top: insets.top + 12 }]}
        >
          <Ionicons name="close" size={28} color="#FFFFFF" />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  media: { width: '100%', borderRadius: 12, backgroundColor: '#000000', overflow: 'hidden' },
  full: { flex: 1, backgroundColor: '#000000' },
  close: { position: 'absolute', right: 16, padding: 6, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.5)' },
});
