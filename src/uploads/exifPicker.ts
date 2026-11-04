import type { RawExif } from './types';

// expo-image-picker's `exif`. On iOS it is the image's {Exif} dictionary with {TIFF} merged
// in (Make, Model, DateTime); on Android it is flat ExifInterface tag names. Both use the
// same names for the tags we need, but we also accept the nested `{Exif}` / `{TIFF}` shape
// in case a version stops flattening.
const SECTIONS = ['', '{Exif}', '{TIFF}'];

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const t = value.replace(/\u0000/g, '').trim();
  return t === '' ? undefined : t;
}

export function normalisePickerExif(exif: Record<string, unknown> | null | undefined): RawExif {
  if (!exif || typeof exif !== 'object') return {};
  const get = (name: string): string | undefined => {
    for (const section of SECTIONS) {
      const dict = section === '' ? exif : (exif[section] as Record<string, unknown> | undefined);
      const v = text(dict?.[name]);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  return {
    dateTimeOriginal: get('DateTimeOriginal'),
    dateTimeDigitized: get('DateTimeDigitized'),
    dateTime: get('DateTime'),
    offsetTime: get('OffsetTime'),
    offsetTimeOriginal: get('OffsetTimeOriginal'),
    offsetTimeDigitized: get('OffsetTimeDigitized'),
    make: get('Make'),
    model: get('Model'),
  };
}
