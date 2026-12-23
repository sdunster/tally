import { describe, expect, it } from "vitest";

import { blobSource, readExif, sniffFormat, takenAtFromExif } from ".";

/** A JPEG whose EXIF says only when it was taken. */
function jpegTaken(at: string): Uint8Array<ArrayBuffer> {
  const u16 = (n: number) => [n & 255, n >> 8];
  const u32 = (n: number) => [...u16(n & 0xffff), ...u16(n >>> 16)];
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const text = [...ascii(at), 0];
  const tiff = [
    ...ascii("II"),
    ...u16(42),
    ...u32(8),
    // One entry, pointing at the Exif directory, which has one entry.
    ...[...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(26), ...u32(0)],
    ...[...u16(1), ...u16(0x9003), ...u16(2), ...u32(text.length)],
    ...[...u32(44), ...u32(0)],
    ...text,
  ];
  const payload = [...ascii("Exif"), 0, 0, ...tiff];
  const length = payload.length + 2;
  return Uint8Array.from([
    ...[0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255],
    ...payload,
    ...[0xff, 0xda, 0, 2, 0xff, 0xd9],
  ]);
}

// The app has the parsers' own tests. This is that they work on a browser's file.
describe("readExif", () => {
  it("reads when a photo was taken from a Blob", async () => {
    const bytes = jpegTaken("2026:12:01 10:30:00");
    expect(sniffFormat(bytes)).toBe("jpeg");
    const exif = await readExif(blobSource(new Blob([bytes])));
    const taken = new Date(2026, 11, 1, 10, 30).getTime() / 1000;
    expect(takenAtFromExif(exif, taken + 60)).toBe(taken);
  });
});
