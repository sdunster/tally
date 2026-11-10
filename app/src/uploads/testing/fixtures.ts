// Synthetic image containers with just enough structure for the metadata readers.

export type TiffTags = {
  make?: string;
  model?: string;
  dateTime?: string;
  dateTimeOriginal?: string;
  dateTimeDigitized?: string;
  offsetTimeOriginal?: string;
};

const enc = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const cstr = (s: string) => [...enc(s), 0];

export function concat(...parts: (number[] | Uint8Array)[]): Uint8Array {
  return Uint8Array.from(parts.flatMap((p) => Array.from(p)));
}

// A TIFF block: IFD0 (Make, Model, DateTime, ExifIFD pointer) and an Exif IFD.
export function buildTiff(tags: TiffTags, little: boolean): number[] {
  const u16 = (v: number) => (little ? [v & 255, v >> 8] : [v >> 8, v & 255]);
  const u32 = (v: number) =>
    little
      ? [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]
      : [(v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255];

  type Entry = { tag: number; value: string } | { tag: number; pointer: true };
  const ifd0: Entry[] = [];
  if (tags.make) ifd0.push({ tag: 0x010f, value: tags.make });
  if (tags.model) ifd0.push({ tag: 0x0110, value: tags.model });
  if (tags.dateTime) ifd0.push({ tag: 0x0132, value: tags.dateTime });
  const exif: Entry[] = [];
  if (tags.dateTimeOriginal) exif.push({ tag: 0x9003, value: tags.dateTimeOriginal });
  if (tags.dateTimeDigitized) exif.push({ tag: 0x9004, value: tags.dateTimeDigitized });
  if (tags.offsetTimeOriginal) exif.push({ tag: 0x9011, value: tags.offsetTimeOriginal });
  if (exif.length) ifd0.push({ tag: 0x8769, pointer: true });
  ifd0.sort((a, b) => a.tag - b.tag);

  const ifdSize = (n: number) => 2 + n * 12 + 4;
  const ifd0At = 8;
  const exifAt = ifd0At + ifdSize(ifd0.length);
  let dataAt = exifAt + (exif.length ? ifdSize(exif.length) : 0);
  const data: number[] = [];

  const encode = (entries: Entry[]) => {
    const out = [...u16(entries.length)];
    for (const e of entries) {
      if ('pointer' in e) {
        out.push(...u16(e.tag), ...u16(4), ...u32(1), ...u32(exifAt));
        continue;
      }
      const bytes = cstr(e.value);
      out.push(...u16(e.tag), ...u16(2), ...u32(bytes.length));
      if (bytes.length <= 4) {
        out.push(...bytes, ...new Array(4 - bytes.length).fill(0));
      } else {
        out.push(...u32(dataAt));
        data.push(...bytes);
        dataAt += bytes.length;
      }
    }
    out.push(...u32(0));
    return out;
  };

  const ifd0Bytes = encode(ifd0);
  const exifBytes = exif.length ? encode(exif) : [];
  return [...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(ifd0At), ...ifd0Bytes, ...exifBytes, ...data];
}

// FF D8, a JFIF segment, an Exif APP1, then image data.
export function buildJpeg(tags: TiffTags, little = true): Uint8Array {
  const payload = [...cstr('Exif').concat([0]).slice(0, 6), ...buildTiff(tags, little)];
  const len = payload.length + 2;
  return concat(
    [0xff, 0xd8],
    [0xff, 0xe0, 0x00, 0x10, ...cstr('JFIF'), 1, 1, 0, 0, 1, 0, 1, 0, 0],
    [0xff, 0xe1, len >> 8, len & 255],
    payload,
    [0xff, 0xda, 0x00, 0x02, 1, 2, 3, 4, 0xff, 0xd9],
  );
}

// A JPEG with no Exif at all.
export const plainJpeg = () => concat([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x02, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);

// RIFF/WEBP with a VP8X chunk, an image chunk, then (as real files have it) EXIF last.
export function buildWebp(tags: TiffTags, little = false): Uint8Array {
  const chunk = (id: string, body: number[]) => {
    const size = [body.length & 255, (body.length >> 8) & 255, (body.length >> 16) & 255, 0];
    return [...enc(id), ...size, ...body, ...(body.length % 2 ? [0] : [])];
  };
  const body = [
    ...enc('WEBP'),
    ...chunk('VP8X', new Array(10).fill(0)),
    ...chunk('VP8 ', new Array(31).fill(7)), // odd length: padded
    ...chunk('EXIF', buildTiff(tags, little)),
  ];
  const size = body.length;
  return concat(enc('RIFF'), [size & 255, (size >> 8) & 255, (size >> 16) & 255, 0], body);
}

const box = (type: string, body: number[]) => {
  const size = body.length + 8;
  return [(size >>> 24) & 255, (size >> 16) & 255, (size >> 8) & 255, size & 255, ...enc(type), ...body];
};
const u32 = (v: number) => [(v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255];
const u16 = (v: number) => [v >> 8, v & 255];

// HEIC: ftyp, meta (hdlr, iinf with an hvc1 and an Exif item, iloc), mdat holding the
// Exif item payload. The Exif item payload begins with a 4-byte offset to the TIFF header.
// `iinfVersion` 0 or 2 exercises both entry-count widths.
export function buildHeic(tags: TiffTags, opts: { little?: boolean; marker?: boolean } = {}): Uint8Array {
  const { little = false, marker = true } = opts;
  const ftyp = box('ftyp', [...enc('heic'), ...u32(0), ...enc('mif1'), ...enc('heic')]);
  const infe = (id: number, type: string) => box('infe', [2, 0, 0, 0, ...u16(id), ...u16(0), ...enc(type), 0]);
  const iinf = box('iinf', [0, 0, 0, 0, ...u16(2), ...infe(1, 'hvc1'), ...infe(2, 'Exif')]);
  const hdlr = box('hdlr', [0, 0, 0, 0, 0, 0, 0, 0, ...enc('pict'), ...new Array(13).fill(0)]);

  const prefix = marker ? cstr('Exif').concat([0]).slice(0, 6) : [];
  const tiff = buildTiff(tags, little);
  const exifItem = [...u32(prefix.length), ...prefix, ...tiff];
  const imageItem = new Array(20).fill(9);

  // iloc v1: offset_size 4, length_size 4, base_offset_size 0, index_size 0.
  const ilocBody = (mdatDataAt: number) => [
    1,
    0,
    0,
    0,
    0x44,
    0x00,
    ...u16(2),
    ...u16(1),
    ...u16(0),
    ...u16(0),
    ...u16(1),
    ...u32(mdatDataAt),
    ...u32(imageItem.length),
    ...u16(2),
    ...u16(0),
    ...u16(0),
    ...u16(1),
    ...u32(mdatDataAt + imageItem.length),
    ...u32(exifItem.length),
  ];
  const ilocLen = box('iloc', ilocBody(0)).length;
  const metaLen = box('meta', [0, 0, 0, 0, ...hdlr, ...iinf, ...new Array(ilocLen).fill(0)]).length;
  const mdatDataAt = ftyp.length + metaLen + 8;
  const meta = box('meta', [0, 0, 0, 0, ...hdlr, ...iinf, ...box('iloc', ilocBody(mdatDataAt))]);
  const mdat = box('mdat', [...imageItem, ...exifItem]);
  return concat(ftyp, meta, mdat);
}
