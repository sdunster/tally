import { Button, Host, Menu, RNHostView } from '@expo/ui/swift-ui';
import { accessibilityLabel, buttonStyle } from '@expo/ui/swift-ui/modifiers';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ADD_OPTIONS, AddPhotoMenu, type AddOption } from '@/photos/components/AddPhotoMenu';
import { assetThumbSource } from '@/photos/images';
import { showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { PhotoPermissionError, pickPhotos, type PhotoSource, type UploadError } from '@/uploads';

import { MAX_ATTACHED_PHOTOS, type AttachmentItem } from '../logic';
import type { AttachedPhotos } from '../useAttachedPhotos';
import { openAttachedPhotos } from '../viewer';
import { UnitPhotoPicker } from './UnitPhotoPicker';

type Source = PhotoSource | 'unit';

const OPTIONS: AddOption<Source>[] = [
  ...ADD_OPTIONS,
  { source: 'unit', label: 'Choose from unit Photos', icon: 'albums', sf: 'rectangle.stack' },
];

const SIZE = 76;

function Tile({
  item,
  photos,
  c,
  onOpen,
}: {
  item: AttachmentItem;
  photos: AttachedPhotos;
  c: Palette;
  onOpen: () => void;
}) {
  const source = item.asset ? assetThumbSource(item.asset) : item.picked ? { uri: item.picked.uri } : null;
  const uploading = !item.asset && !item.error;
  return (
    <View style={styles.tileWrap}>
      <Pressable
        onPress={item.asset ? onOpen : item.error && item.retryable ? () => photos.retry(item.key) : undefined}
        accessibilityRole={item.asset ? 'imagebutton' : 'button'}
        accessibilityLabel={item.asset ? 'Photo' : item.error ? `Upload failed: ${item.error}` : 'Photo uploading'}
        accessibilityHint={item.error && item.retryable ? 'Tries the upload again' : undefined}
        style={[styles.tile, { backgroundColor: c.surfaceAlt }]}
      >
        {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        {uploading ? (
          <View style={styles.overlay}>
            <ActivityIndicator color="#FFFFFF" />
            <View style={styles.progressTrack}>
              <View style={[styles.progressBar, { width: `${Math.round(item.progress * 100)}%` }]} />
            </View>
          </View>
        ) : item.error ? (
          <View style={styles.overlay}>
            <Ionicons name={item.retryable ? 'refresh' : 'alert-circle'} size={24} color="#FFFFFF" />
          </View>
        ) : null}
      </Pressable>
      <Pressable
        onPress={() => photos.remove(item.key)}
        accessibilityRole="button"
        accessibilityLabel="Remove photo"
        hitSlop={8}
        style={[styles.remove, { backgroundColor: c.surface }]}
      >
        <Ionicons name="close-circle" size={22} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

// The PHOTOS part of an edit form: the attached photos (tap one to view it, × to remove it)
// and a tile that adds more from the camera, the library, Files or the unit's Photos.
export function PhotoAttachments({
  photos,
  locationId,
  c,
}: {
  photos: AttachedPhotos;
  locationId: string | null;
  c: Palette;
}) {
  const [menu, setMenu] = useState(false);
  const [unitPicker, setUnitPicker] = useState(false);
  const { items, remaining } = photos;

  const choose = async (source: Source) => {
    if (source === 'unit') {
      setUnitPicker(true);
      return;
    }
    const rejected: UploadError[] = [];
    try {
      const picked = await pickPhotos(source, {
        limit: remaining,
        onRejected: (_name, error) => rejected.push(error),
      });
      if (picked.length > 0) photos.addPicked(picked);
    } catch (e) {
      if (e instanceof PhotoPermissionError && !e.canAskAgain) {
        Alert.alert('Camera is off', e.message, [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]);
      } else {
        showError('Couldn’t add photos', e);
      }
      return;
    }
    if (rejected.length > 0) {
      showError('Some files weren’t added', new Error([...new Set(rejected.map((e) => e.message))].join('\n')));
    }
  };

  const ready = items.flatMap((i) => (i.asset ? [i.asset] : []));
  const open = (item: AttachmentItem) => item.asset && openAttachedPhotos(ready, ready.indexOf(item.asset));
  const failed = items.find((i) => !i.asset && i.error);
  const addLabel = (
    <>
      <Ionicons name="camera" size={24} color={c.accent} />
      <Text style={{ color: c.accent, fontSize: 13, fontWeight: '600' }}>Add</Text>
    </>
  );

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.map((item) => (
          <Tile key={item.key} item={item} photos={photos} c={c} onOpen={() => open(item)} />
        ))}
        {remaining > 0 && locationId ? (
          Platform.OS === 'ios' ? (
            // A native menu that grows out of the tile. SwiftUI handles the tap, so the label
            // is a plain view rather than a Pressable.
            <Host matchContents>
              <Menu
                modifiers={[buttonStyle('plain'), accessibilityLabel('Add photos')]}
                label={
                  <RNHostView matchContents>
                    <View style={[styles.tile, styles.add, { borderColor: c.border, backgroundColor: c.surface }]}>
                      {addLabel}
                    </View>
                  </RNHostView>
                }
              >
                {OPTIONS.map((option) => (
                  <Button
                    key={option.source}
                    label={option.label}
                    systemImage={option.sf}
                    onPress={() => choose(option.source)}
                  />
                ))}
              </Menu>
            </Host>
          ) : (
            <Pressable
              onPress={() => setMenu(true)}
              accessibilityRole="button"
              accessibilityLabel="Add photos"
              style={({ pressed }) => [
                styles.tile,
                styles.add,
                { borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : c.surface },
              ]}
            >
              {addLabel}
            </Pressable>
          )
        ) : null}
      </ScrollView>
      <Text style={[styles.hint, { color: failed ? c.danger : c.textMuted }]}>
        {failed
          ? failed.error
          : items.length === 0
            ? `Optional. Up to ${MAX_ATTACHED_PHOTOS}, from the camera, your library, Files or the unit’s Photos.`
            : `${items.length} of ${MAX_ATTACHED_PHOTOS}. Everyone at the unit can see them.`}
      </Text>
      {Platform.OS === 'ios' ? null : (
        <AddPhotoMenu visible={menu} onChoose={choose} onClose={() => setMenu(false)} c={c} options={OPTIONS} />
      )}
      {locationId && unitPicker ? (
        <UnitPhotoPicker
          visible
          locationId={locationId}
          max={remaining}
          attachedIds={photos.assetIds}
          onPick={photos.addAssets}
          onClose={() => setUnitPicker(false)}
          c={c}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, padding: 12 },
  tileWrap: { paddingTop: 6, paddingRight: 6 },
  tile: { width: SIZE, height: SIZE, borderRadius: 8, overflow: 'hidden' },
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 6,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  progressTrack: { width: SIZE - 20, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)' },
  progressBar: { height: 3, borderRadius: 2, backgroundColor: '#FFFFFF' },
  remove: { position: 'absolute', top: 0, right: 0, borderRadius: 11 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
});
