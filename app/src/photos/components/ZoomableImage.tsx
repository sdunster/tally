import { Image } from 'expo-image';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Asset } from '@/uploads/types';
import { resolveApiUrl } from '@/uploads/url';

import { clamp, doubleTapTo, fitSize, maxTranslation, pinchTo, shouldDismiss } from '../zoom';
import { assetThumbSource } from '../images';

const SPRING = { damping: 22, stiffness: 220, mass: 0.6 };
const ZOOMED_ABOVE = 1.01;

function setBackdrop(backdrop: SharedValue<number>, value: number) {
  'worklet';
  backdrop.value = value;
}

// One page of the viewer: a photo that can be pinched, panned and double-tapped to zoom,
// tapped once (to show or hide the overlay) and, when not zoomed, dragged down to close.
// Shows the display size, then the full size while zoomed in.
export function ZoomableImage({
  asset,
  width,
  height,
  backdrop,
  onTap,
  onZoomChange,
  onDismiss,
  dragToDismiss = true,
}: {
  asset: Asset;
  width: number;
  height: number;
  // 1 normally, fading towards 0 as the picture is dragged away, for the viewer's backdrop.
  backdrop: SharedValue<number>;
  onTap: () => void;
  onZoomChange: (zoomed: boolean) => void;
  onDismiss: () => void;
  // Off where the system's own transition handles dragging away.
  dragToDismiss?: boolean;
}) {
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const start = useSharedValue({ scale: 1, x: 0, y: 0 });
  const isZoomed = useSharedValue(false);
  const [zoomed, setZoomed] = useState(false);

  const page = useMemo(() => ({ width, height }), [width, height]);
  const aspect = asset.width && asset.height ? asset.width / asset.height : null;
  const fit = useMemo(() => fitSize(page, aspect), [page, aspect]);

  const reportZoom = useCallback(
    (z: boolean) => {
      setZoomed(z);
      onZoomChange(z);
    },
    [onZoomChange],
  );

  const pinch = usePinchGesture({
    onActivate: () => {
      'worklet';
      start.value = { scale: scale.value, x: tx.value, y: ty.value };
    },
    onUpdate: (e) => {
      'worklet';
      const next = pinchTo(page, fit, start.value, e.scale, { x: e.focalX - width / 2, y: e.focalY - height / 2 });
      scale.value = next.scale;
      tx.value = next.x;
      ty.value = next.y;
      const z = next.scale > ZOOMED_ABOVE;
      if (z !== isZoomed.value) {
        isZoomed.value = z;
        scheduleOnRN(reportZoom, z);
      }
    },
    onDeactivate: () => {
      'worklet';
      // Pinched out past the fit: settle back to it.
      if (scale.value <= ZOOMED_ABOVE) {
        scale.value = withSpring(1, SPRING);
        tx.value = withSpring(0, SPRING);
        ty.value = withSpring(0, SPRING);
        if (isZoomed.value) {
          isZoomed.value = false;
          scheduleOnRN(reportZoom, false);
        }
      }
    },
  });

  // Moves the zoomed picture around.
  const pan = usePanGesture({
    enabled: zoomed,
    maxPointers: 1,
    onActivate: () => {
      'worklet';
      start.value = { scale: scale.value, x: tx.value, y: ty.value };
    },
    onUpdate: (e) => {
      'worklet';
      const max = maxTranslation(page, fit, scale.value);
      tx.value = clamp(start.value.x + e.translationX, -max.x, max.x);
      ty.value = clamp(start.value.y + e.translationY, -max.y, max.y);
    },
  });

  // Drags the unzoomed picture down (or up) to close. Horizontal drags are left to the pager.
  const dismiss = usePanGesture({
    enabled: dragToDismiss && !zoomed,
    maxPointers: 1,
    activeOffsetY: [-12, 12],
    failOffsetX: [-12, 12],
    onUpdate: (e) => {
      'worklet';
      ty.value = e.translationY;
      setBackdrop(backdrop, 1 - Math.min(1, Math.abs(e.translationY) / (height * 0.5)));
    },
    onDeactivate: (e) => {
      'worklet';
      if (shouldDismiss(e.translationY, e.velocityY)) {
        ty.value = withTiming(Math.sign(e.translationY || 1) * height, { duration: 180 });
        scheduleOnRN(onDismiss);
      } else {
        ty.value = withSpring(0, SPRING);
        setBackdrop(backdrop, withTiming(1, { duration: 150 }));
      }
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      'worklet';
      const target = doubleTapTo(
        page,
        fit,
        { scale: scale.value, x: tx.value, y: ty.value },
        { x: e.x - width / 2, y: e.y - height / 2 },
      );
      scale.value = withTiming(target.scale, { duration: 220 });
      tx.value = withTiming(target.x, { duration: 220 });
      ty.value = withTiming(target.y, { duration: 220 });
      const z = target.scale > ZOOMED_ABOVE;
      isZoomed.value = z;
      scheduleOnRN(reportZoom, z);
    },
  });

  const singleTap = useTapGesture({
    requireToFail: doubleTap,
    onActivate: () => {
      'worklet';
      scheduleOnRN(onTap);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, dismiss, doubleTap, singleTap);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const display = resolveApiUrl(asset.displayUrl);
  const full = resolveApiUrl(asset.fullUrl);
  return (
    <GestureDetector gesture={gesture}>
      <View style={{ width, height }} collapsable={false}>
        <Animated.View style={[StyleSheet.absoluteFill, animated]}>
          {display ? (
            <Image
              source={{ uri: display, cacheKey: `${asset.id}:display` }}
              placeholder={assetThumbSource(asset) ?? undefined}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              accessibilityLabel="Photo"
            />
          ) : null}
          {zoomed && full ? (
            <Image
              source={{ uri: full, cacheKey: `${asset.id}:full` }}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              transition={150}
            />
          ) : null}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
