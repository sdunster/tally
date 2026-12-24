/* eslint-disable no-control-regex -- copied from the app (see index.ts) */
import type { ByteSource } from "./bytes";
import { sniffFormat, SNIFF_BYTES } from "./sniff";
import type { RawExif } from "./types";

// A small EXIF reader for files that did not come through the image picker (so have no
// picker-provided exif): JPEG, HEIC and WebP. It reads only the byte ranges it needs
// through a ByteSource, takes only the tags we send (never GPS) and never throws on
// damaged data: it returns what it could read.

const MAX_TIFF = 1024 * 1024;
const MAX_META = 8 * 1024 * 1024;

const TAG_MAKE = 0x010f;
const TAG_MODEL = 0x0110;
const TAG_DATETIME = 0x0132;
const TAG_EXIF_IFD = 0x8769;
const TAG_OFFSET_TIME = 0x9010;
const TAG_DATETIME_ORIGINAL = 0x9003;
const TAG_DATETIME_DIGITIZED = 0x9004;
const TAG_OFFSET_TIME_ORIGINAL = 0x9011;
const TAG_OFFSET_TIME_DIGITIZED = 0x9012;

const ascii = (b: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...b.subarray(start, Math.min(end, b.length)));

const u32be = (b: Uint8Array, o: number) =>
  ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u64be = (b: Uint8Array, o: number) =>
  u32be(b, o) * 2 ** 32 + u32be(b, o + 4);

// A big-endian unsigned integer of 0 to 8 bytes.
function uintBe(b: Uint8Array, o: number, size: number): number {
  if (size === 0) return 0;
  if (size === 8) return u64be(b, o);
  let v = 0;
  for (let i = 0; i < size; i++) v = v * 256 + b[o + i];
  return v;
}

// Reads a TIFF structure (the part of an EXIF block that starts with "II" or "MM").
export function parseTiff(tiff: Uint8Array): RawExif {
  const out: RawExif = {};
  if (tiff.length < 8) return out;
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!little && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return out;
  const u16 = (o: number) =>
    little ? tiff[o] | (tiff[o + 1] << 8) : u16be(tiff, o);
  const u32 = (o: number) =>
    little
      ? (tiff[o] |
          (tiff[o + 1] << 8) |
          (tiff[o + 2] << 16) |
          (tiff[o + 3] << 24)) >>>
        0
      : u32be(tiff, o);
  if (u16(2) !== 42) return out;

  // Calls `visit(tag, readString, readLong)` for each entry of the IFD at `offset`.
  const walk = (
    offset: number,
    visit: (tag: number, type: number, count: number, valueAt: number) => void,
  ) => {
    if (offset < 8 || offset + 2 > tiff.length) return;
    const n = Math.min(u16(offset), 512);
    for (let i = 0; i < n; i++) {
      const e = offset + 2 + i * 12;
      if (e + 12 > tiff.length) return;
      const type = u16(e + 2);
      const count = u32(e + 4);
      // Values of 4 bytes or fewer live in the entry itself, others at an offset.
      const size =
        type === 2 || type === 1 ? count : type === 4 ? count * 4 : 0;
      const valueAt = size <= 4 ? e + 8 : u32(e + 8);
      visit(u16(e), type, count, valueAt);
    }
  };
  const str = (type: number, count: number, at: number): string | undefined => {
    if (type !== 2 || count < 1 || count > 4096 || at + count > tiff.length)
      return undefined;
    const s = ascii(tiff, at, at + count)
      .replace(/\u0000.*$/s, "")
      .trim();
    return s === "" ? undefined : s;
  };

  let exifIfd = 0;
  walk(u32(4), (tag, type, count, at) => {
    if (tag === TAG_MAKE) out.make = str(type, count, at);
    else if (tag === TAG_MODEL) out.model = str(type, count, at);
    else if (tag === TAG_DATETIME) out.dateTime = str(type, count, at);
    else if (tag === TAG_EXIF_IFD && type === 4 && at + 4 <= tiff.length)
      exifIfd = u32(at);
  });
  if (exifIfd) {
    walk(exifIfd, (tag, type, count, at) => {
      if (tag === TAG_DATETIME_ORIGINAL)
        out.dateTimeOriginal = str(type, count, at);
      else if (tag === TAG_DATETIME_DIGITIZED)
        out.dateTimeDigitized = str(type, count, at);
      else if (tag === TAG_OFFSET_TIME) out.offsetTime = str(type, count, at);
      else if (tag === TAG_OFFSET_TIME_ORIGINAL)
        out.offsetTimeOriginal = str(type, count, at);
      else if (tag === TAG_OFFSET_TIME_DIGITIZED)
        out.offsetTimeDigitized = str(type, count, at);
    });
  }
  return out;
}

// An EXIF payload may start with the "Exif\0\0" marker; the TIFF header follows.
function tiffAfterMarker(payload: Uint8Array): Uint8Array {
  return ascii(payload, 0, 4) === "Exif" ? payload.subarray(6) : payload;
}

async function readJpeg(source: ByteSource): Promise<RawExif> {
  let pos = 2;
  for (let i = 0; i < 200 && pos + 4 <= source.size; i++) {
    const head = await source.read(pos, 4);
    if (head.length < 4 || head[0] !== 0xff) return {};
    const marker = head[1];
    if (marker === 0xff) {
      pos += 1; // fill byte
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return {}; // image data starts: no Exif before it
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      pos += 2; // markers with no length
      continue;
    }
    const length = u16be(head, 2);
    if (length < 2) return {};
    if (marker === 0xe1 && length - 2 <= MAX_TIFF + 6) {
      const seg = await source.read(pos + 4, length - 2);
      if (ascii(seg, 0, 4) === "Exif") return parseTiff(seg.subarray(6));
    }
    pos += 2 + length;
  }
  return {};
}

async function readWebp(source: ByteSource): Promise<RawExif> {
  let pos = 12;
  for (let i = 0; i < 1000 && pos + 8 <= source.size; i++) {
    const head = await source.read(pos, 8);
    if (head.length < 8) return {};
    const size =
      (head[4] | (head[5] << 8) | (head[6] << 16) | (head[7] << 24)) >>> 0;
    if (ascii(head, 0, 4) === "EXIF") {
      if (size > MAX_TIFF) return {};
      return parseTiff(tiffAfterMarker(await source.read(pos + 8, size)));
    }
    pos += 8 + size + (size % 2);
  }
  return {};
}

// ISO BMFF (HEIC/HEIF): find the item of type "Exif" in meta > iinf, locate it through
// meta > iloc, and read its payload, which starts with a 4-byte big-endian offset to the
// TIFF header.
async function readHeic(source: ByteSource): Promise<RawExif> {
  // Top-level boxes: find `meta`.
  let pos = 0;
  let meta: Uint8Array | null = null;
  for (let i = 0; i < 64 && pos + 8 <= source.size; i++) {
    const head = await source.read(pos, 16);
    if (head.length < 8) return {};
    let size = u32be(head, 0);
    let header = 8;
    if (size === 1) {
      if (head.length < 16) return {};
      size = u64be(head, 8);
      header = 16;
    } else if (size === 0) {
      size = source.size - pos;
    }
    if (size < header) return {};
    if (ascii(head, 4, 8) === "meta") {
      if (size > MAX_META) return {};
      meta = await source.read(pos + header, size - header);
      break;
    }
    pos += size;
  }
  if (!meta || meta.length < 4) return {};

  // meta is a FullBox: skip version and flags, then child boxes.
  const children = (
    box: Uint8Array,
    start: number,
  ): { type: string; body: Uint8Array }[] => {
    const list: { type: string; body: Uint8Array }[] = [];
    let p = start;
    while (p + 8 <= box.length) {
      let size = u32be(box, p);
      let header = 8;
      if (size === 1) {
        if (p + 16 > box.length) break;
        size = u64be(box, p + 8);
        header = 16;
      } else if (size === 0) {
        size = box.length - p;
      }
      if (size < header || p + size > box.length) break;
      list.push({
        type: ascii(box, p + 4, p + 8),
        body: box.subarray(p + header, p + size),
      });
      p += size;
    }
    return list;
  };
  const kids = children(meta, 4);

  // The Exif item's ID.
  const iinf = kids.find((k) => k.type === "iinf");
  const iloc = kids.find((k) => k.type === "iloc");
  if (!iinf || !iloc) return {};
  const iinfVersion = iinf.body[0];
  let exifId: number | null = null;
  for (const infe of children(iinf.body, iinfVersion === 0 ? 6 : 8)) {
    if (infe.type !== "infe") continue;
    const version = infe.body[0];
    if (version < 2) continue;
    const idSize = version === 2 ? 2 : 4;
    const id = uintBe(infe.body, 4, idSize);
    if (ascii(infe.body, 4 + idSize + 2, 4 + idSize + 6) === "Exif") {
      exifId = id;
      break;
    }
  }
  if (exifId === null) return {};

  // Its extent.
  const b = iloc.body;
  const version = b[0];
  const offsetSize = b[4] >> 4;
  const lengthSize = b[4] & 15;
  const baseOffsetSize = b[5] >> 4;
  const indexSize = version === 1 || version === 2 ? b[5] & 15 : 0;
  let p = 6;
  const count = version < 2 ? u16be(b, p) : u32be(b, p);
  p += version < 2 ? 2 : 4;
  for (let i = 0; i < count && p < b.length; i++) {
    const itemId = version < 2 ? u16be(b, p) : u32be(b, p);
    p += version < 2 ? 2 : 4;
    let method = 0;
    if (version === 1 || version === 2) {
      method = u16be(b, p) & 15;
      p += 2;
    }
    p += 2; // data_reference_index
    const base = uintBe(b, p, baseOffsetSize);
    p += baseOffsetSize;
    const extents = u16be(b, p);
    p += 2;
    let first: { offset: number; length: number } | null = null;
    for (let e = 0; e < extents; e++) {
      p += indexSize;
      const offset = uintBe(b, p, offsetSize);
      p += offsetSize;
      const length = uintBe(b, p, lengthSize);
      p += lengthSize;
      first ??= { offset, length };
    }
    if (itemId !== exifId) continue;
    if (method !== 0 || !first || first.length < 8 || first.length > MAX_TIFF)
      return {};
    const payload = await source.read(base + first.offset, first.length);
    if (payload.length < 8) return {};
    const tiffStart = 4 + u32be(payload, 0);
    return parseTiff(tiffAfterMarker(payload.subarray(tiffStart)));
  }
  return {};
}

// The EXIF fields we use, from the file's own bytes. Empty when there are none.
export async function readExif(source: ByteSource): Promise<RawExif> {
  try {
    const format = sniffFormat(await source.read(0, SNIFF_BYTES));
    if (format === "jpeg") return await readJpeg(source);
    if (format === "webp") return await readWebp(source);
    if (format === "heic") return await readHeic(source);
  } catch {
    // Damaged metadata is not worth failing an upload for.
  }
  return {};
}
