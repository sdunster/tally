import { bytesSource } from '../bytes';
import { PhotoTooLargeError, UnsupportedFormatError } from '../errors';
import { inspectPhoto } from '../inspect';
import { MAX_UPLOAD_BYTES, preparePhoto } from '../prepare';
import { buildHeic, buildJpeg } from '../testing/fixtures';

const mockManipulate = jest.fn();
const mockFileSize = jest.fn();
jest.mock('expo-file-system', () => ({ File: class {}, FileMode: { ReadOnly: 'r' } }));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: (uri: string) => mockManipulate(uri) },
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('../bytes', () => ({ ...jest.requireActual('../bytes'), fileSize: (uri: string) => mockFileSize(uri) }));

const NOW = Date.UTC(2024, 5, 1) / 1000;
const item = {
  uri: 'file:///cache/IMG_0001.HEIC',
  source: 'library' as const,
  filename: 'IMG_0001.HEIC',
  width: 4032,
  height: 3024,
};

describe('inspectPhoto', () => {
  it('uses the picker exif, sniffs the type from the bytes and ignores the extension', async () => {
    const photo = await inspectPhoto(
      {
        ...item,
        exif: {
          DateTimeOriginal: '2024:05:01 10:20:30',
          OffsetTimeOriginal: '+10:00',
          Make: 'Apple',
          Model: 'iPhone 15',
        },
      },
      NOW,
      bytesSource(buildJpeg({})),
    );
    expect(photo).toMatchObject({
      mimeType: 'image/jpeg',
      width: 4032,
      height: 3024,
      filename: 'IMG_0001.HEIC',
      metadata: { takenAt: Date.UTC(2024, 4, 1, 0, 20, 30) / 1000, cameraMake: 'Apple', cameraModel: 'iPhone 15' },
    });
  });

  it("fills in from the file's own exif when the picker had none (Files)", async () => {
    const heic = buildHeic({
      make: 'Apple',
      model: 'iPhone 13',
      dateTimeOriginal: '2024:05:01 10:20:30',
      offsetTimeOriginal: '+10:00',
    });
    const photo = await inspectPhoto(
      { uri: 'file:///x.heic', source: 'files', filename: 'x.heic' },
      NOW,
      bytesSource(heic),
    );
    expect(photo.mimeType).toBe('image/heic');
    expect(photo.byteSize).toBe(heic.length);
    expect(photo.metadata).toEqual({
      takenAt: Date.UTC(2024, 4, 1, 0, 20, 30) / 1000,
      cameraMake: 'Apple',
      cameraModel: 'iPhone 13',
    });
  });

  it('drops an implausible taken-at time', async () => {
    const photo = await inspectPhoto(
      { ...item, exif: { DateTimeOriginal: '2030:01:01 00:00:00', OffsetTimeOriginal: '+00:00' } },
      NOW,
      bytesSource(buildJpeg({})),
    );
    expect(photo.metadata.takenAt).toBeUndefined();
  });

  it.each([
    ['PNG', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]],
    ['a PDF', [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]],
  ])('rejects %s with the friendly error', async (_n, bytes) => {
    const error = await inspectPhoto(item, NOW, bytesSource(Uint8Array.from(bytes))).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnsupportedFormatError);
    expect((error as Error).message).toBe('Only JPEG, HEIC and WebP photos can be added');
  });
});

describe('preparePhoto', () => {
  const picked = (over = {}) => ({ ...item, mimeType: 'image/jpeg' as const, byteSize: 5000, metadata: {}, ...over });

  it('passes JPEG and WebP through unchanged', async () => {
    await expect(preparePhoto(picked({ filename: 'a.jpg', uri: 'file:///a.jpg' }))).resolves.toMatchObject({
      uri: 'file:///a.jpg',
      contentType: 'image/jpeg',
      byteSize: 5000,
    });
    expect(mockManipulate).not.toHaveBeenCalled();
  });

  it('converts HEIC to JPEG at 0.92 and re-reads the size', async () => {
    const saveAsync = jest.fn(async () => ({ uri: 'file:///cache/out.jpg', width: 4032, height: 3024 }));
    mockManipulate.mockReturnValue({ renderAsync: async () => ({ saveAsync }) });
    mockFileSize.mockReturnValue(3_000_000);
    const prepared = await preparePhoto(picked({ mimeType: 'image/heic', byteSize: 2_000_000 }));
    expect(saveAsync).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.92 });
    expect(prepared).toEqual({
      uri: 'file:///cache/out.jpg',
      contentType: 'image/jpeg',
      byteSize: 3_000_000,
      width: 4032,
      height: 3024,
      filename: 'IMG_0001.jpg',
    });
  });

  it('enforces 30 MiB after conversion', async () => {
    mockManipulate.mockReturnValue({
      renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///out.jpg', width: 1, height: 1 }) }),
    });
    mockFileSize.mockReturnValue(MAX_UPLOAD_BYTES + 1);
    await expect(preparePhoto(picked({ mimeType: 'image/heic', byteSize: 1000 }))).rejects.toBeInstanceOf(
      PhotoTooLargeError,
    );
    // A small HEIC that converts to something small is fine.
    mockFileSize.mockReturnValue(MAX_UPLOAD_BYTES);
    await expect(preparePhoto(picked({ mimeType: 'image/heic' }))).resolves.toBeDefined();
  });
});
