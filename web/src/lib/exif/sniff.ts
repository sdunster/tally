import type { PhotoMimeType } from "./types";

export type PhotoFormat = "jpeg" | "webp" | "heic";

export const FORMAT_MIME: Record<PhotoFormat, PhotoMimeType> = {
  jpeg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
};

// Bytes needed by sniffFormat.
export const SNIFF_BYTES = 64;

const HEIC_MAJOR = new Set([
  "heic",
  "heix",
  "hevc",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);
// Brands that only HEVC-coded images carry; the generic mif1 and msf1 also appear in AVIF.
const HEVC_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "heim",
  "heis",
  "hevm",
  "hevs",
]);

const ascii = (b: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...b.subarray(start, Math.min(end, b.length)));

// Which photo format a file is, judged by its first bytes only (never the extension or the
// declared type). Null for anything else: PNG, GIF, PDF, DNG, video, AVIF, ...
export function sniffFormat(bytes: Uint8Array): PhotoFormat | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return "jpeg";
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 12) === "WEBP"
  )
    return "webp";
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
    const major = ascii(bytes, 8, 12);
    if (HEIC_MAJOR.has(major)) return "heic";
    // Compatible brands follow the 4-byte minor version, up to the box's end.
    const boxSize =
      ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    const end = Math.min(boxSize, bytes.length);
    for (let i = 16; i + 4 <= end; i += 4) {
      if (HEVC_BRANDS.has(ascii(bytes, i, i + 4))) return "heic";
    }
  }
  return null;
}
