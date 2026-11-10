import { withFileBytes, type ByteSource } from './bytes';
import { PhotoUnreadableError, UnsupportedFormatError } from './errors';
import { normalisePickerExif } from './exifPicker';
import { readExif } from './exifReader';
import { takenAtFromExif } from './exifTime';
import { FORMAT_MIME, sniffFormat, SNIFF_BYTES, type PhotoFormat } from './sniff';
import type { PhotoMetadata, PhotoSource, PickedPhoto, RawExif } from './types';

const MAX_TEXT = 100;

export function metadataFromExif(exif: RawExif, nowSeconds: number): PhotoMetadata {
  const clip = (s: string | undefined) => (s ? s.slice(0, MAX_TEXT) : undefined);
  const metadata: PhotoMetadata = {};
  const takenAt = takenAtFromExif(exif, nowSeconds);
  if (takenAt !== undefined) metadata.takenAt = takenAt;
  const cameraMake = clip(exif.make);
  if (cameraMake) metadata.cameraMake = cameraMake;
  const cameraModel = clip(exif.model);
  if (cameraModel) metadata.cameraModel = cameraModel;
  return metadata;
}

// What a picker handed us: the file, plus whatever the picker itself knew about it.
export type PickerItem = {
  uri: string;
  source: PhotoSource;
  filename?: string | null;
  width?: number;
  height?: number;
  // expo-image-picker's `exif`, when it was asked for.
  exif?: Record<string, unknown> | null;
};

const fallbackName = (uri: string, format: PhotoFormat) => {
  const last = decodeURIComponent(uri.split('?')[0].split('/').pop() ?? '');
  return last || `photo.${format === 'jpeg' ? 'jpg' : format}`;
};

// Checks an item is a JPEG, HEIC or WebP by its first bytes and gathers its metadata from
// the original. `bytes` is for tests; otherwise the file at item.uri is read.
export async function inspectPhoto(
  item: PickerItem,
  nowSeconds = Math.floor(Date.now() / 1000),
  bytes?: ByteSource,
): Promise<PickedPhoto> {
  const run = async (source: ByteSource): Promise<PickedPhoto> => {
    const format = sniffFormat(await source.read(0, SNIFF_BYTES));
    if (!format) throw new UnsupportedFormatError(item.filename ?? undefined);

    // The picker's exif first; the file's own bytes for whatever it did not have.
    let metadata = metadataFromExif(normalisePickerExif(item.exif), nowSeconds);
    if (metadata.takenAt === undefined || !metadata.cameraMake || !metadata.cameraModel) {
      const fromFile = metadataFromExif(await readExif(source), nowSeconds);
      metadata = { ...fromFile, ...definedOnly(metadata) };
    }
    return {
      uri: item.uri,
      mimeType: FORMAT_MIME[format],
      width: item.width && item.width > 0 ? item.width : 0,
      height: item.height && item.height > 0 ? item.height : 0,
      byteSize: source.size,
      filename: item.filename || fallbackName(item.uri, format),
      metadata,
      source: item.source,
    };
  };

  try {
    return await (bytes ? run(bytes) : withFileBytes(item.uri, run));
  } catch (e) {
    if (e instanceof UnsupportedFormatError) throw e;
    throw new PhotoUnreadableError();
  }
}

function definedOnly<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
