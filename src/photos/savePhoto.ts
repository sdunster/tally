import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library';
import { Alert, Linking, Platform } from 'react-native';

import { confirm, showError } from '@/tasks/confirm';
import type { Asset } from '@/uploads/types';
import { resolveApiUrl } from '@/uploads/url';

// Saving a photo to the phone's photo library, from the full-screen viewers. The photos are
// served as WebP, which iOS Photos may not take, so the largest image is downloaded to the
// cache, converted to JPEG, saved, and both files are removed again.

export const SAVE_CONFIRM_TITLE = 'Save photo?';
export const SAVE_CONFIRM_MESSAGE =
  'Only save this photo if you understand NSW SES and your unit’s rules and procedures for sharing photos. If in doubt, ask unit management.';
export const SAVE_CONFIRM_ACTION = 'I understand, save';
export const SAVE_JPEG_QUALITY = 0.92;

// Saving needs the native library, which the web preview does not have.
export const canSavePhotos = () => Platform.OS !== 'web';

// The largest image the viewer has: the full size, else the display size.
export function savePhotoUrl(asset: Asset): string | null {
  return resolveApiUrl(asset.fullUrl ?? asset.displayUrl);
}

export class SavePhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SavePhotoError';
  }
}

export type SaveOutcome = { status: 'saved' } | { status: 'denied'; canAskAgain: boolean };

function removeQuietly(uri: string | null) {
  if (!uri) return;
  try {
    new File(uri).delete();
  } catch {
    // Already gone, or the system will clear the cache.
  }
}

// Asks for add-only access, then downloads, converts and saves the photo. Resolves with
// `denied` if the member refuses access; throws SavePhotoError if the photo could not be
// downloaded, converted or saved.
export async function savePhotoToLibrary(asset: Asset): Promise<SaveOutcome> {
  const url = savePhotoUrl(asset);
  if (!url) throw new SavePhotoError('This photo isn’t ready to save yet.');

  const permission = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
  if (!permission.granted) return { status: 'denied', canAskAgain: permission.canAskAgain };

  let downloaded: string | null = null;
  let converted: string | null = null;
  try {
    try {
      const target = new File(Paths.cache, `save-${asset.id}-${Date.now()}.webp`);
      downloaded = target.uri;
      await File.downloadFileAsync(url, target, { idempotent: true });
    } catch {
      throw new SavePhotoError('The photo couldn’t be downloaded. Check your connection and try again.');
    }
    try {
      const image = await ImageManipulator.manipulate(downloaded).renderAsync();
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: SAVE_JPEG_QUALITY });
      converted = saved.uri;
    } catch {
      throw new SavePhotoError('The photo couldn’t be converted to save it.');
    }
    try {
      await MediaLibrary.Asset.create(converted);
    } catch {
      throw new SavePhotoError('The photo couldn’t be saved to your photo library.');
    }
    return { status: 'saved' };
  } finally {
    removeQuietly(downloaded);
    removeQuietly(converted);
  }
}

// The whole action: confirm every time, then save, then tell the member how it went.
// `onSaving` reports whether a save is in progress, for disabling the button.
export function confirmAndSavePhoto(asset: Asset, onSaving?: (saving: boolean) => void) {
  confirm(SAVE_CONFIRM_TITLE, SAVE_CONFIRM_MESSAGE, SAVE_CONFIRM_ACTION, async () => {
    onSaving?.(true);
    try {
      const outcome = await savePhotoToLibrary(asset);
      if (outcome.status === 'saved') {
        Alert.alert('Photo saved', 'It’s in your photo library.');
      } else if (outcome.canAskAgain) {
        Alert.alert('Photo not saved', 'Tally needs permission to save photos to your photo library.');
      } else {
        Alert.alert(
          'Photo library is off',
          'To save photos, allow Tally to add photos to your photo library in Settings.',
          [
            { text: 'Not now', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ],
        );
      }
    } catch (e) {
      showError('Couldn’t save the photo', e);
    } finally {
      onSaving?.(false);
    }
  });
}
