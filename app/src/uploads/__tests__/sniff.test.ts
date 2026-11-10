import { sniffFormat } from '../sniff';
import { buildHeic, buildJpeg, buildWebp, concat } from '../testing/fixtures';

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const ftyp = (major: string, ...compat: string[]) =>
  concat([0, 0, 0, 16 + compat.length * 4], ascii('ftyp'), ascii(major), [0, 0, 0, 0], ...compat.map(ascii));

describe('sniffFormat', () => {
  it('recognises JPEG, WebP and HEIC by their first bytes', () => {
    expect(sniffFormat(buildJpeg({}))).toBe('jpeg');
    expect(sniffFormat(buildWebp({}))).toBe('webp');
    expect(sniffFormat(buildHeic({}))).toBe('heic');
  });

  it.each(['heic', 'heix', 'hevc', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'])(
    'accepts the %s major brand',
    (b) => {
      expect(sniffFormat(ftyp(b))).toBe('heic');
    },
  );

  it('accepts a HEVC compatible brand when the major brand is something else', () => {
    expect(sniffFormat(ftyp('iso8', 'isom', 'heic'))).toBe('heic');
  });

  it('refuses AVIF, MP4 and QuickTime', () => {
    expect(sniffFormat(ftyp('avif', 'mif1', 'miaf'))).toBeNull();
    expect(sniffFormat(ftyp('isom', 'iso2', 'mp41'))).toBeNull();
    expect(sniffFormat(ftyp('qt  '))).toBeNull();
  });

  it('refuses PNG, GIF, PDF, TIFF/DNG, and a RIFF that is not WebP', () => {
    expect(sniffFormat(Uint8Array.from([0x89, ...ascii('PNG'), 13, 10, 26, 10, 0, 0, 0, 0]))).toBeNull();
    expect(sniffFormat(Uint8Array.from(ascii('GIF89a......')))).toBeNull();
    expect(sniffFormat(Uint8Array.from(ascii('%PDF-1.7\n%....')))).toBeNull();
    expect(sniffFormat(Uint8Array.from([0x49, 0x49, 42, 0, 8, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(sniffFormat(concat(ascii('RIFF'), [0, 0, 0, 0], ascii('WAVE')))).toBeNull();
  });

  it('refuses short or empty input', () => {
    expect(sniffFormat(new Uint8Array())).toBeNull();
    expect(sniffFormat(Uint8Array.from([0xff, 0xd8]))).toBeNull();
  });
});
