import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import type { Asset } from '@/uploads/types';

import { canSavePhotos, confirmAndSavePhoto } from '../savePhoto';

const OVERLAY_TEXT = '#FFFFFF';

// The viewers' "Save to photo library" button, for the top bar. Asks first, every time (see
// confirmAndSavePhoto). Takes the place of the bar's spacer where it can't save (the web).
export function SavePhotoButton({ asset }: { asset: Asset }) {
  const [saving, setSaving] = useState(false);
  if (!canSavePhotos()) return <View style={styles.button} />;
  return (
    <Pressable
      onPress={() => !saving && confirmAndSavePhoto(asset, setSaving)}
      disabled={saving}
      accessibilityRole="button"
      accessibilityLabel="Save photo"
      accessibilityState={{ disabled: saving, busy: saving }}
      hitSlop={10}
      style={({ pressed }) => [styles.button, { opacity: pressed || saving ? 0.6 : 1 }]}
    >
      {saving ? (
        <ActivityIndicator color={OVERLAY_TEXT} />
      ) : (
        <Ionicons name="download-outline" size={24} color={OVERLAY_TEXT} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
