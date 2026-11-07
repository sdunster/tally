import { Ionicons } from '@expo/vector-icons';
import { type ComponentProps, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import type { Asset } from '@/uploads/types';

import { canCopyPhotos, canSavePhotos, confirmAndCopyPhoto, confirmAndSavePhoto } from '../savePhoto';

const OVERLAY_TEXT = '#FFFFFF';
const BUTTON = 36;
const GAP = 8;

// The width of PhotoActions, for the viewers to balance it with the close button so the
// count stays centred.
export const PHOTO_ACTIONS_WIDTH = BUTTON * 2 + GAP;

// The viewers' "Copy photo" and "Save to photo library" buttons, for the top bar. Each
// warns first unless the member chose "don't ask me again" (see savePhoto.ts). Where they
// can't work (the web) they leave their space empty.
export function PhotoActions({ asset }: { asset: Asset }) {
  return (
    <View style={styles.row}>
      {canCopyPhotos() ? (
        <ActionButton icon="copy-outline" label="Copy photo" run={(onBusy) => confirmAndCopyPhoto(asset, onBusy)} />
      ) : null}
      {canSavePhotos() ? (
        <ActionButton icon="download-outline" label="Save photo" run={(onBusy) => confirmAndSavePhoto(asset, onBusy)} />
      ) : null}
    </View>
  );
}

function ActionButton({
  icon,
  label,
  run,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  run: (onBusy: (busy: boolean) => void) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Pressable
      onPress={() => !busy && run(setBusy)}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }}
      hitSlop={6}
      style={({ pressed }) => [styles.button, { opacity: pressed || busy ? 0.6 : 1 }]}
    >
      {busy ? <ActivityIndicator color={OVERLAY_TEXT} /> : <Ionicons name={icon} size={24} color={OVERLAY_TEXT} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { width: PHOTO_ACTIONS_WIDTH, flexDirection: 'row', justifyContent: 'flex-end', gap: GAP },
  button: { width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: 'center', justifyContent: 'center' },
});
