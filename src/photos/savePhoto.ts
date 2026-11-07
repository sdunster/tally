import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library';
import { Alert, Linking, Platform } from 'react-native';

import { showError } from '@/tasks/confirm';
import type { Asset } from '@/uploads/types';
import { resolveApiUrl } from '@/uploads/url';

import { isWarningSkipped, type PhotoWarning, skipWarning } from './warnings';

// Saving a photo to the phone's photo library, or copying it to the clipboard, from the
// full-screen viewers. The photos are served as WebP, which iOS Photos (and many apps a
// copied photo is pasted into) may not take, so the largest image is downloaded to the
// cache, converted to JPEG, saved or copied, and both files are removed again.

export const SAVE_CONFIRM_TITLE = 'Save photo?';
export const SAVE_CONFIRM_MESSAGE =
  'Only save this photo if you understand NSW SES and your unit’s rules and procedures for sharing photos. If in doubt, ask unit management.';
export const SAVE_CONFIRM_ACTION = 'I understand, save';
export const SAVE_CONFIRM_SKIP_ACTION = 'Save, don’t ask me again';

export const COPY_CONFIRM_TITLE = 'Copy photo?';
export const COPY_CONFIRM_MESSAGE =
  'Only copy this photo if you understand NSW SES and your unit’s rules and procedures for sharing photos. If in doubt, ask unit management.';
export const COPY_CONFIRM_ACTION = 'I understand, copy';
export const COPY_CONFIRM_SKIP_ACTION = 'Copy, don’t ask me again';

export const SAVE_JPEG_QUALITY = 0.92;

// Saving and copying need native modules, which the web preview does not have.
export const canSavePhotos = () => Platform.OS !== 'web';
export const canCopyPhotos = () => Platform.OS !== 'web';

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

type Jpeg = { uri: string; base64?: string };

// Downloads the largest image, converts it to JPEG (with its Base64 data when asked), hands
// it to `handle`, and removes both temporary files however that went. `verb` ("save", "copy")
// is for the error messages and the temporary file's name.
async function withJpeg<T>(
  url: string,
  asset: Asset,
  verb: 'save' | 'copy',
  base64: boolean,
  handle: (jpeg: Jpeg) => Promise<T>,
): Promise<T> {
  let downloaded: string | null = null;
  let converted: string | null = null;
  try {
    try {
      const target = new File(Paths.cache, `${verb}-${asset.id}-${Date.now()}.webp`);
      downloaded = target.uri;
      await File.downloadFileAsync(url, target, { idempotent: true });
    } catch {
      throw new SavePhotoError('The photo couldn’t be downloaded. Check your connection and try again.');
    }
    let jpeg: Jpeg;
    try {
      const image = await ImageManipulator.manipulate(downloaded).renderAsync();
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: SAVE_JPEG_QUALITY, base64 });
      converted = saved.uri;
      jpeg = { uri: saved.uri, base64: saved.base64 };
    } catch {
      throw new SavePhotoError(`The photo couldn’t be converted to ${verb} it.`);
    }
    return await handle(jpeg);
  } finally {
    removeQuietly(downloaded);
    removeQuietly(converted);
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

  return withJpeg(url, asset, 'save', false, async (jpeg) => {
    try {
      await MediaLibrary.Asset.create(jpeg.uri);
    } catch {
      throw new SavePhotoError('The photo couldn’t be saved to your photo library.');
    }
    return { status: 'saved' } as const;
  });
}

// Downloads, converts and puts the photo on the clipboard, as a JPEG image. Needs no
// permission. Throws SavePhotoError if the photo could not be downloaded, converted or copied.
export async function copyPhotoToClipboard(asset: Asset): Promise<void> {
  const url = savePhotoUrl(asset);
  if (!url) throw new SavePhotoError('This photo isn’t ready to copy yet.');

  await withJpeg(url, asset, 'copy', true, async (jpeg) => {
    try {
      if (!jpeg.base64) throw new Error('no image data');
      await Clipboard.setImageAsync(jpeg.base64);
    } catch {
      throw new SavePhotoError('The photo couldn’t be copied to the clipboard.');
    }
  });
}

type Warning = { title: string; message: string; action: string; skipAction: string };

const WARNINGS: Record<PhotoWarning, Warning> = {
  save: {
    title: SAVE_CONFIRM_TITLE,
    message: SAVE_CONFIRM_MESSAGE,
    action: SAVE_CONFIRM_ACTION,
    skipAction: SAVE_CONFIRM_SKIP_ACTION,
  },
  copy: {
    title: COPY_CONFIRM_TITLE,
    message: COPY_CONFIRM_MESSAGE,
    action: COPY_CONFIRM_ACTION,
    skipAction: COPY_CONFIRM_SKIP_ACTION,
  },
};

// The warning before saving or copying, unless the member chose "don't ask me again" for
// that action. Its third button does the action and remembers the choice (see warnings.ts).
async function warnThen(warning: PhotoWarning, run: () => void) {
  if (await isWarningSkipped(warning)) {
    run();
    return;
  }
  const { title, message, action, skipAction } = WARNINGS[warning];
  Alert.alert(title, message, [
    { text: action, style: 'default', onPress: run },
    {
      text: skipAction,
      style: 'default',
      onPress: () => {
        void skipWarning(warning);
        run();
      },
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

// The whole save action: warn (unless turned off), then save, then tell the member how it
// went. `onSaving` reports whether a save is in progress, for disabling the button.
export function confirmAndSavePhoto(asset: Asset, onSaving?: (saving: boolean) => void): Promise<void> {
  return warnThen('save', async () => {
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

// The whole copy action, like confirmAndSavePhoto. `onCopying` reports whether a copy is in
// progress, for disabling the button.
export function confirmAndCopyPhoto(asset: Asset, onCopying?: (copying: boolean) => void): Promise<void> {
  return warnThen('copy', async () => {
    onCopying?.(true);
    try {
      await copyPhotoToClipboard(asset);
      Alert.alert('Photo copied', 'You can paste it into another app.');
    } catch (e) {
      showError('Couldn’t copy the photo', e);
    } finally {
      onCopying?.(false);
    }
  });
}
