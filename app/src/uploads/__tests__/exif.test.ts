import { bytesSource } from '../bytes';
import { normalisePickerExif } from '../exifPicker';
import { readExif } from '../exifReader';
import { parseExifDate, sanitiseTakenAt, takenAtFromExif } from '../exifTime';
import { buildHeic, buildJpeg, buildWebp, plainJpeg } from '../testing/fixtures';

const tags = {
  make: 'Apple',
  model: 'iPhone 15 Pro',
  dateTime: '2024:05:01 10:20:31',
  dateTimeOriginal: '2024:05:01 10:20:30',
  dateTimeDigitized: '2024:05:01 10:20:29',
  offsetTimeOriginal: '+10:00',
};

describe('readExif', () => {
  const expected = {
    make: 'Apple',
    model: 'iPhone 15 Pro',
    dateTime: '2024:05:01 10:20:31',
    dateTimeOriginal: '2024:05:01 10:20:30',
    dateTimeDigitized: '2024:05:01 10:20:29',
    offsetTimeOriginal: '+10:00',
  };

  it.each([
    ['JPEG, little-endian', buildJpeg(tags, true)],
    ['JPEG, big-endian', buildJpeg(tags, false)],
    ['WebP, little-endian', buildWebp(tags, true)],
    ['WebP, big-endian', buildWebp(tags, false)],
    ['HEIC, big-endian', buildHeic(tags, { little: false })],
    ['HEIC, little-endian', buildHeic(tags, { little: true })],
    ['HEIC without the Exif marker', buildHeic(tags, { marker: false })],
  ])('reads %s', async (_name, bytes) => {
    const exif = await readExif(bytesSource(bytes));
    expect(exif).toMatchObject(expected);
  });

  it('returns nothing for files without Exif or with damaged Exif', async () => {
    expect(await readExif(bytesSource(plainJpeg()))).toEqual({});
    const jpeg = buildJpeg(tags);
    expect(await readExif(bytesSource(jpeg.slice(0, 40)))).toBeDefined();
    const heic = buildHeic(tags);
    expect(await readExif(bytesSource(heic.slice(0, heic.length - 60)))).toBeDefined();
    expect(await readExif(bytesSource(Uint8Array.from([1, 2, 3])))).toEqual({});
  });

  it('reads only the ranges it needs, not the whole file', async () => {
    const bytes = buildWebp(tags);
    const reads: number[] = [];
    const source = bytesSource(bytes);
    await readExif({
      size: source.size,
      read: (o, n) => {
        reads.push(n);
        return source.read(o, n);
      },
    });
    expect(Math.max(...reads)).toBeLessThan(bytes.length);
  });

  it('does not read GPS', async () => {
    const exif = await readExif(bytesSource(buildJpeg(tags)));
    expect(Object.keys(exif).some((k) => /gps/i.test(k))).toBe(false);
  });
});

describe('normalisePickerExif', () => {
  it('reads iOS (Exif merged with TIFF) and Android (flat) shapes', () => {
    const ios = {
      DateTimeOriginal: '2024:05:01 10:20:30',
      OffsetTimeOriginal: '+10:00',
      Make: 'Apple',
      Model: 'iPhone 15 Pro',
      ColorSpace: 1,
      GPSLatitude: -34.5,
    };
    const android = {
      DateTimeOriginal: '2024:05:01 10:20:30',
      Make: 'Google',
      Model: 'Pixel 8',
      DateTime: '2024:05:01 10:20:31',
    };
    expect(normalisePickerExif(ios)).toMatchObject({
      dateTimeOriginal: '2024:05:01 10:20:30',
      offsetTimeOriginal: '+10:00',
      make: 'Apple',
      model: 'iPhone 15 Pro',
    });
    expect(normalisePickerExif(android)).toMatchObject({
      make: 'Google',
      model: 'Pixel 8',
      dateTime: '2024:05:01 10:20:31',
    });
  });

  it('reads nested {Exif} and {TIFF} dictionaries', () => {
    const nested = {
      '{Exif}': { DateTimeOriginal: '2024:05:01 10:20:30', OffsetTimeOriginal: '+10:00' },
      '{TIFF}': { Make: 'Apple', Model: 'iPhone 12' },
      '{GPS}': { Latitude: 1 },
    };
    expect(normalisePickerExif(nested)).toMatchObject({
      dateTimeOriginal: '2024:05:01 10:20:30',
      make: 'Apple',
      model: 'iPhone 12',
    });
  });

  it('copes with nothing, blanks and non-strings', () => {
    expect(normalisePickerExif(null)).toEqual({});
    expect(normalisePickerExif({ Make: '  ', Model: 5, DateTimeOriginal: '' }).make).toBeUndefined();
    expect(normalisePickerExif({ Make: 'Canon\u0000' }).make).toBe('Canon');
  });
});

describe('taken-at time', () => {
  const NOW = Date.UTC(2024, 5, 1) / 1000;

  it('uses the offset when there is one', () => {
    expect(parseExifDate('2024:05:01 10:20:30', '+10:00')).toBe(Date.UTC(2024, 4, 1, 0, 20, 30) / 1000);
    expect(parseExifDate('2024:05:01 10:20:30', '-03:30')).toBe(Date.UTC(2024, 4, 1, 13, 50, 30) / 1000);
  });

  it("otherwise reads the time in the phone's time zone", () => {
    const expected = new Date(2024, 4, 1, 10, 20, 30).getTime() / 1000;
    expect(parseExifDate('2024:05:01 10:20:30')).toBe(expected);
    expect(parseExifDate('2024:05:01 10:20:30', 'nonsense')).toBe(expected);
  });

  // Jest can't switch time zones mid-run (its `process.env` is a copy, so setting TZ there
  // never reaches the clock), so this checks against whatever zone the tests run in: the
  // wall time is shifted by that zone's offset at that moment (none in UTC, ten hours in
  // Sydney in May).
  it('is zone-aware: the wall time is shifted by the zone’s offset', () => {
    const offsetMinutes = new Date(Date.UTC(2024, 4, 1, 10, 20, 30)).getTimezoneOffset();
    expect(parseExifDate('2024:05:01 10:20:30')).toBe(Date.UTC(2024, 4, 1, 10, 20, 30) / 1000 + offsetMinutes * 60);
  });

  it('rejects unset camera clocks and garbage', () => {
    expect(parseExifDate('0000:00:00 00:00:00')).toBeUndefined();
    expect(parseExifDate('2024:13:01 10:20:30')).toBeUndefined();
    expect(parseExifDate('yesterday')).toBeUndefined();
    expect(parseExifDate(undefined)).toBeUndefined();
  });

  it('falls back from DateTimeOriginal to DateTimeDigitized to DateTime', () => {
    const base = { offsetTimeOriginal: '+00:00' };
    expect(
      takenAtFromExif(
        { ...base, dateTimeOriginal: '2024:05:01 01:00:00', dateTimeDigitized: '2024:05:02 01:00:00' },
        NOW,
      ),
    ).toBe(Date.UTC(2024, 4, 1, 1) / 1000);
    expect(
      takenAtFromExif(
        { dateTimeDigitized: '2024:05:02 01:00:00', offsetTimeDigitized: '+00:00', dateTime: '2024:05:03 01:00:00' },
        NOW,
      ),
    ).toBe(Date.UTC(2024, 4, 2, 1) / 1000);
    expect(
      takenAtFromExif(
        { dateTimeOriginal: '0000:00:00 00:00:00', dateTime: '2024:05:03 01:00:00', offsetTime: '+00:00' },
        NOW,
      ),
    ).toBe(Date.UTC(2024, 4, 3, 1) / 1000);
    expect(takenAtFromExif({}, NOW)).toBeUndefined();
  });

  it('drops times more than a day ahead or more than five years old', () => {
    const day = 86_400;
    expect(sanitiseTakenAt(NOW + day - 1, NOW)).toBe(NOW + day - 1);
    expect(sanitiseTakenAt(NOW + day + 1, NOW)).toBeUndefined();
    expect(sanitiseTakenAt(NOW - 5 * 365 * day + 1, NOW)).toBeDefined();
    expect(sanitiseTakenAt(NOW - 5 * 365 * day - 1, NOW)).toBeUndefined();
    expect(
      takenAtFromExif({ dateTimeOriginal: '2001:01:01 00:00:00', offsetTimeOriginal: '+00:00' }, NOW),
    ).toBeUndefined();
  });
});
