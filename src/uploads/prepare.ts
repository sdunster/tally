import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { fileSize } from './bytes';
import { PhotoTooLargeError, PhotoUnreadableError } from './errors';
import type { PickedPhoto, PreparedPhoto } from './types';

// SESLogin refuses anything larger.
export const MAX_UPLOAD_BYTES = 31_457_280;
export const HEIC_TO_JPEG_QUALITY = 0.92;

const swapExtension = (name: string, ext: string) => `${name.replace(/\.[^./\\]*$/, '')}.${ext}`;

// Turns a picked photo into the file to upload: JPEG and WebP go up unchanged; HEIC/HEIF
// is converted to JPEG at full resolution. Throws PhotoTooLargeError if the result is over
// 30 MiB.
export async function preparePhoto(photo: PickedPhoto): Promise<PreparedPhoto> {
  let prepared: PreparedPhoto;
  if (photo.mimeType === 'image/heic') {
    try {
      const image = await ImageManipulator.manipulate(photo.uri).renderAsync();
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: HEIC_TO_JPEG_QUALITY });
      prepared = {
        uri: saved.uri,
        contentType: 'image/jpeg',
        // The converted file's size, not the original's.
        byteSize: fileSize(saved.uri),
        width: saved.width,
        height: saved.height,
        filename: swapExtension(photo.filename, 'jpg'),
      };
    } catch {
      throw new PhotoUnreadableError('That photo could not be converted. Try a different one.');
    }
  } else {
    const size = photo.width > 0 && photo.height > 0 ? null : await imageSize(photo.uri);
    prepared = {
      uri: photo.uri,
      contentType: photo.mimeType,
      byteSize: photo.byteSize,
      width: size?.width ?? photo.width,
      height: size?.height ?? photo.height,
      filename: photo.filename,
    };
  }
  if (prepared.byteSize > MAX_UPLOAD_BYTES) throw new PhotoTooLargeError(prepared.byteSize, MAX_UPLOAD_BYTES);
  if (prepared.byteSize <= 0) throw new PhotoUnreadableError();
  return prepared;
}

// The pixel size, for a file the picker did not size (Files). It is only a hint for the
// server, so failing to get it is fine.
async function imageSize(uri: string): Promise<{ width: number; height: number } | null> {
  try {
    const image = await ImageManipulator.manipulate(uri).renderAsync();
    return { width: image.width, height: image.height };
  } catch {
    return null;
  }
}
