import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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

import { PHOTO_ACTIONS_WIDTH, PhotoActions } from '@/photos/components/PhotoActions';
import { ZoomableImage } from '@/photos/components/ZoomableImage';
import { usePhotosContext } from '@/photos/PhotosContext';
import { expiresIn, formatWhen } from '@/photos/time';
import type { Photo } from '@/photos/types';
import { useUploaderName } from '@/photos/useMemberNames';
import { confirm, showError } from '@/tasks/confirm';

const OVERLAY_TEXT = '#FFFFFF';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/photos');
}

// The viewer: swipe between the stream's photos, pinch or double-tap to zoom, drag down or
// press the close button to leave. One tap shows or hides the details and the delete button.
export default function PhotoViewer() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { photos, hasMore, loadMore, hidePhoto } = usePhotosContext();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<Photo>>(null);
  const [index, setIndex] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [overlay, setOverlay] = useState(true);
  const [hiding, setHiding] = useState(false);
  const backdrop = useSharedValue(1);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));

  // Start on the photo that was opened; the stream may shift (and shrink) underneath.
  const [start, setStart] = useState<number | null>(null);
  if (start === null && photos) {
    setStart(
      Math.max(
        0,
        photos.findIndex((p) => p.id === id),
      ),
    );
  }
  const at = Math.min(index ?? start ?? 0, Math.max(0, (photos?.length ?? 1) - 1));
  const current = photos?.[at] ?? null;
  const uploader = useUploaderName(current?.createdBy ?? null);

  // Nothing left to show: the stream is empty.
  useEffect(() => {
    if (photos && photos.length === 0) close();
  }, [photos]);

  const onScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
      setZoomed(false);
    },
    [width],
  );

  const onTap = useCallback(() => setOverlay((o) => !o), []);

  const markForDeletion = () => {
    if (!current || hiding || !photos) return;
    const target = current;
    const count = photos.length;
    confirm(
      'Hide this photo for everyone?',
      'It will be deleted after 7 days. This can’t be undone.',
      'Hide photo',
      async () => {
        setHiding(true);
        try {
          await hidePhoto(target.id);
          // The next photo slides into place; at the end, show the one before.
          if (at >= count - 1 && count > 1) {
            setIndex(count - 2);
            requestAnimationFrame(() => list.current?.scrollToOffset({ offset: (count - 2) * width, animated: false }));
          }
        } catch (e) {
          showError('Couldn’t hide the photo', e);
        } finally {
          setHiding(false);
        }
      },
      true,
    );
  };

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} />
      {photos && photos.length > 0 ? (
        <FlatList
          ref={list}
          key={`${width}x${height}`}
          data={photos}
          extraData={at}
          keyExtractor={(p) => p.id}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={at}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          initialNumToRender={1}
          windowSize={3}
          maxToRenderPerBatch={2}
          onMomentumScrollEnd={onScrollEnd}
          onEndReached={hasMore ? loadMore : undefined}
          onEndReachedThreshold={1}
          renderItem={({ item }) => (
            <ZoomableImage
              asset={item.asset}
              width={width}
              height={height}
              backdrop={backdrop}
              onTap={onTap}
              onZoomChange={setZoomed}
              onDismiss={close}
            />
          )}
        />
      ) : (
        <ActivityIndicator color={OVERLAY_TEXT} style={StyleSheet.absoluteFill} />
      )}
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
              {at + 1} of {photos?.length}
              {hasMore ? '+' : ''}
            </Text>
            <PhotoActions asset={current.asset} />
          </Animated.View>
          <Animated.View
            entering={FadeIn.duration(150)}
            exiting={FadeOut.duration(150)}
            style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}
            pointerEvents="box-none"
          >
            <View style={styles.info}>
              {current.takenAt ? <Text style={styles.line}>Taken {formatWhen(current.takenAt)}</Text> : null}
              <Text style={styles.line}>
                Uploaded {formatWhen(current.createdAt)} by {uploader}
              </Text>
              <Text style={styles.lineMuted}>{expiresIn(current.expiresAt)}</Text>
            </View>
            <Pressable
              onPress={markForDeletion}
              disabled={hiding}
              accessibilityRole="button"
              accessibilityLabel="Mark for deletion"
              style={({ pressed }) => [styles.delete, { opacity: pressed || hiding ? 0.6 : 1 }]}
            >
              <Ionicons name="trash" size={18} color="#FF6B6B" />
              <Text style={styles.deleteText}>Mark for deletion</Text>
            </Pressable>
          </Animated.View>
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
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  info: { gap: 3 },
  line: { color: OVERLAY_TEXT, fontSize: 15 },
  lineMuted: { color: 'rgba(255,255,255,0.7)', fontSize: 14 },
  delete: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 6 },
  deleteText: { color: '#FF6B6B', fontSize: 16, fontWeight: '600' },
});
