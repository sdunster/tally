import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { attachedPhotosToView } from '@/attachments/viewer';
import { PHOTO_ACTIONS_WIDTH, PhotoActions } from '@/photos/components/PhotoActions';
import { ZoomableImage } from '@/photos/components/ZoomableImage';
import { formatWhen } from '@/photos/time';

const OVERLAY_TEXT = '#FFFFFF';

function close() {
  if (router.canGoBack()) router.back();
}

// The photos attached to a task, piece of equipment or map pin: swipe between them, pinch or
// double-tap to zoom, drag down or press the close button to leave.
export default function AttachedPhotoViewer() {
  // Read once: what was opened stays put while the viewer is up.
  const [viewing] = useState(attachedPhotosToView);
  const assets = viewing?.assets ?? [];
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(viewing?.index ?? 0);
  const [zoomed, setZoomed] = useState(false);
  const [overlay, setOverlay] = useState(true);
  const backdrop = useSharedValue(1);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const current = assets[index] ?? null;

  // Opened with nothing to show (say, after the app reloaded on this screen).
  useEffect(() => {
    if (assets.length === 0) close();
  }, [assets.length]);

  const onScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
      setZoomed(false);
    },
    [width],
  );
  const onTap = useCallback(() => setOverlay((o) => !o), []);

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
      <FlatList
        key={`${width}x${height}`}
        data={assets}
        keyExtractor={(a) => a.id}
        horizontal
        pagingEnabled
        scrollEnabled={!zoomed}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={Math.min(index, Math.max(0, assets.length - 1))}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        initialNumToRender={1}
        windowSize={3}
        onMomentumScrollEnd={onScrollEnd}
        renderItem={({ item }) => (
          <ZoomableImage
            asset={item}
            width={width}
            height={height}
            backdrop={backdrop}
            onTap={onTap}
            onZoomChange={setZoomed}
            onDismiss={close}
          />
        )}
      />
      {overlay && current ? (
        <>
          <Animated.View
            entering={FadeIn.duration(150)}
            exiting={FadeOut.duration(150)}
            style={[styles.top, { paddingTop: insets.top + 8 }]}
            pointerEvents="box-none"
          >
            <View style={styles.side}>
              <Pressable
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel="Close"
                hitSlop={10}
                style={styles.close}
              >
                <Ionicons name="close" size={24} color={OVERLAY_TEXT} />
              </Pressable>
            </View>
            <Text style={styles.count}>
              {index + 1} of {assets.length}
            </Text>
            <PhotoActions asset={current} />
          </Animated.View>
          {current.takenAt ? (
            <Animated.View
              entering={FadeIn.duration(150)}
              exiting={FadeOut.duration(150)}
              style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}
              pointerEvents="none"
            >
              <Text style={styles.line}>Taken {formatWhen(current.takenAt)}</Text>
            </Animated.View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { backgroundColor: '#000000' },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  side: { width: PHOTO_ACTIONS_WIDTH },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  count: { color: OVERLAY_TEXT, fontSize: 15, fontWeight: '600' },
  bottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  line: { color: OVERLAY_TEXT, fontSize: 15 },
});
