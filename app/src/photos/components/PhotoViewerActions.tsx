import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';
import type { Asset } from '@/uploads/types';

import { canSharePhotos, confirmAndSavePhotos, confirmAndSavePhotosToFiles, confirmAndSharePhotos } from '../savePhoto';

const OVERLAY_TEXT = '#FFFFFF';
const DANGER = '#FF6B6B';

type IconName = ComponentProps<typeof Ionicons>['name'];

// The photo viewer's actions, along the bottom: on iOS in the native toolbar. iOS's share sheet has its own Save Images and Save to Files; Android's only has whatever apps
// are installed, so there it gets buttons for saving too.
export function PhotoViewerActions({
  asset,
  onDelete,
  deleting,
}: {
  asset: Asset;
  onDelete: () => void;
  deleting: boolean;
}) {
  const c = usePalette();
  const [working, setWorking] = useState(false);
  const callbacks = { onBusy: (label: string | null) => setWorking(label !== null) };
  const busy = working || deleting;
  const share = () => confirmAndSharePhotos([asset], callbacks);

  if (Platform.OS === 'ios') {
    return (
      <>
        <Stack.Toolbar>
          <Stack.Toolbar.Button icon="trash" disabled={busy} onPress={onDelete} tintColor={DANGER}>
            Delete
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Spacer />
          <Stack.Toolbar.Button icon="square.and.arrow.up" disabled={busy} onPress={share} tintColor={c.accent}>
            Share
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
        {busy ? <ActivityIndicator color={OVERLAY_TEXT} /> : null}
      </>
    );
  }

  return (
    <View style={styles.row}>
      <Action icon="trash-outline" label="Delete" color={DANGER} disabled={busy} onPress={onDelete} />
      {canSharePhotos() ? (
        <>
          <Action icon="share-outline" label="Share" disabled={busy} onPress={share} />
          <Action
            icon="folder-outline"
            label="Save to Files"
            disabled={busy}
            onPress={() => confirmAndSavePhotosToFiles([asset], callbacks)}
          />
          <Action
            icon="download-outline"
            label="Save to Photos"
            disabled={busy}
            onPress={() => confirmAndSavePhotos([asset], callbacks)}
          />
        </>
      ) : null}
    </View>
  );
}

function Action({
  icon,
  label,
  color = OVERLAY_TEXT,
  disabled: off,
  onPress,
}: {
  icon: IconName;
  label: string;
  color?: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      style={({ pressed }) => [styles.action, { opacity: pressed || off ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={24} color={color} />
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  action: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 6 },
  label: { fontSize: 12, fontWeight: '500' },
});
