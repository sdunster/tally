import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import { PhotoPermissionError, UploadError } from './errors';
import { inspectPhoto, type PickerItem } from './inspect';
import type { PhotoSource, PickedPhoto } from './types';

export type PickPhotosOptions = {
  // The most photos to return (library and files). Default 10.
  limit?: number;
  // Called for each picked file that was refused (e.g. a PNG), when others were accepted.
  // If every file was refused, the first error is thrown instead.
  onRejected?: (filename: string | undefined, error: UploadError) => void;
};

// What the files picker is asked for. Android filters on these; iOS may show more, which
// is why every file is sniffed afterwards.
export const FILE_PICKER_TYPES = ['image/jpeg', 'image/heic', 'image/heif', 'image/webp'];

const DEFAULT_LIMIT = 10;

// The clipboard only hands over decoded images, so a copied photo has to be encoded again.
const CLIPBOARD_JPEG_QUALITY = 0.92;

// Asks the member for photos from the camera, the photo library or the Files app, or takes
// the one on the clipboard, and returns the accepted ones with their metadata read from the
// originals. Throws PhotoPermissionError if camera access is refused. A cancelled picker
// returns [], as does a clipboard with no image or a refused iOS paste prompt.
export async function pickPhotos(source: PhotoSource, options: PickPhotosOptions = {}): Promise<PickedPhoto[]> {
  const limit = Math.max(1, options.limit ?? DEFAULT_LIMIT);
  const items = await pickItems(source, limit);
  const photos: PickedPhoto[] = [];
  const rejected: { filename?: string; error: UploadError }[] = [];
  for (const item of items.slice(0, limit)) {
    try {
      photos.push(await inspectPhoto(item));
    } catch (e) {
      if (!(e instanceof UploadError)) throw e;
      rejected.push({ filename: item.filename ?? undefined, error: e });
    }
  }
  if (photos.length === 0 && rejected.length > 0) throw rejected[0].error;
  for (const r of rejected) options.onRejected?.(r.filename, r.error);
  return photos;
}

async function pickItems(source: PhotoSource, limit: number): Promise<PickerItem[]> {
  if (source === 'clipboard') {
    const image = await Clipboard.getImageAsync({ format: 'jpeg', jpegQuality: CLIPBOARD_JPEG_QUALITY });
    if (!image) return [];
    const filename = `clipboard-${Date.now()}.jpg`;
    const file = new File(Paths.cache, filename);
    // The data comes with a "data:image/jpeg;base64," prefix. The size is left out because
    // iOS reports it in points, and the upload reads the real one from the file.
    await file.write(image.data.slice(image.data.indexOf(',') + 1), { encoding: 'base64' });
    return [{ uri: file.uri, source, filename }];
  }

  if (source === 'files') {
    const result = await DocumentPicker.getDocumentAsync({
      type: FILE_PICKER_TYPES,
      multiple: limit > 1,
      copyToCacheDirectory: true,
    });
    if (result.canceled) return [];
    return result.assets.map((a) => ({ uri: a.uri, source, filename: a.name }));
  }

  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new PhotoPermissionError('camera', permission.canAskAgain);
  }
  const common = {
    mediaTypes: ['images'] as ImagePicker.MediaType[],
    // No editing and full quality: the file is passed through untouched. Without Current,
    // iOS may transcode HEIC and drop what we want to read.
    quality: 1,
    exif: true,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(common)
      : await ImagePicker.launchImageLibraryAsync({
          ...common,
          allowsMultipleSelection: limit > 1,
          selectionLimit: limit,
        });
  if (result.canceled) return [];
  return result.assets.map((a) => ({
    uri: a.uri,
    source,
    filename: a.fileName,
    width: a.width,
    height: a.height,
    exif: a.exif,
  }));
}
