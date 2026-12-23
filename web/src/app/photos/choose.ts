/** Checking the files someone picked, dropped or pasted, before any are uploaded. */
import {
  blobSource,
  readExif,
  SNIFF_BYTES,
  sniffFormat,
  takenAtFromExif,
  type PhotoFormat,
} from "../../lib/exif";
import { toJpeg, UploadError, type AssetFile } from "../assetUpload";
import { nowSeconds } from "../meetings/time";

/** What the file picker offers. Every file is checked anyway. */
export const ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

const MAX_CAMERA_CHARS = 100;

/** A file that is a photo, to add to the unit's. */
export interface ChosenPhoto {
  readonly file: File;
  readonly format: PhotoFormat | "png";
  /** An object URL of the file. Whoever holds the photo last calls {@link release}. */
  readonly previewUrl: string;
}

export interface Chosen {
  readonly photos: readonly ChosenPhoto[];
  /** Why each of the other files was left out. */
  readonly refused: readonly string[];
}

export function release(photos: readonly ChosenPhoto[]) {
  for (const p of photos) URL.revokeObjectURL(p.previewUrl);
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** By what is in it: names and declared types can be missing or wrong. */
async function formatOf(file: File): Promise<ChosenPhoto["format"] | null> {
  try {
    const start = await blobSource(file).read(0, SNIFF_BYTES);
    return PNG.every((b, i) => start[i] === b) ? "png" : sniffFormat(start);
  } catch {
    // A folder, or a file that has gone.
    return null;
  }
}

/** Of the browsers, only Safari reads HEIC, so whether this one does is found out. */
async function readable(file: File): Promise<boolean> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  bitmap?.close();
  return bitmap !== null;
}

export async function choosePhotos(files: readonly File[]): Promise<Chosen> {
  const photos: ChosenPhoto[] = [];
  const refused: string[] = [];
  let readsHeic = false;
  for (const file of files) {
    const format = await formatOf(file);
    if (!format) {
      refused.push(`“${file.name}” isn't a JPEG, PNG, WebP or HEIC photo.`);
      continue;
    }
    if (format === "heic" && !readsHeic) {
      readsHeic = await readable(file);
      if (!readsHeic) {
        refused.push(
          `“${file.name}” is a HEIC photo, which this browser can't read. Use Safari or the Tally app, or save it as a JPEG first.`,
        );
        continue;
      }
    }
    photos.push({ file, format, previewUrl: URL.createObjectURL(file) });
  }
  return { photos, refused };
}

/** The file to upload: as it is if the API takes it, else as a JPEG. */
export async function prepare({
  file,
  format,
}: ChosenPhoto): Promise<AssetFile> {
  const exif = await readExif(blobSource(file));
  const details = {
    takenAt: takenAtFromExif(exif, nowSeconds()),
    cameraMake: exif.make?.slice(0, MAX_CAMERA_CHARS),
    cameraModel: exif.model?.slice(0, MAX_CAMERA_CHARS),
  };
  if (format === "jpeg" || format === "webp") {
    // Its type comes from its name, which may be wrong. This doesn't copy it.
    const blob = file.slice(0, file.size, `image/${format}`);
    return { ...details, blob, filename: file.name };
  }
  const jpeg = await toJpeg(file);
  if (!jpeg) throw new UploadError(`“${file.name}” couldn't be read.`);
  const filename = `${file.name.replace(/\.[^.]*$/, "")}.jpg`;
  return { ...details, ...jpeg, filename };
}
