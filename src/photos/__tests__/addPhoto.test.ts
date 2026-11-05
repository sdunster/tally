import { GraphQLRequestError } from '@/api/graphql';
import {
  PhotoPermissionError,
  UnsupportedFormatError,
  UploadNetworkError,
  UploadRateLimitedError,
} from '@/uploads/errors';
import type { CreateAssetUploadInput, UploadsApi } from '@/uploads/types';

import { addPhoto, describeFailure, GENERIC_FAILURE } from '../addPhoto';
import { pickAndAdd } from '../pickAndAdd';
import { asset, photo, picked } from '../testing/fixtures';
import type { PhotosApi } from '../types';

jest.mock('@/api/config', () => ({ apiConfig: { graphqlUrl: 'https://api.example.com/graphql' } }));
jest.mock('expo-file-system', () => ({ File: class {}, FileMode: { ReadOnly: 'r' } }));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));

const uploadsApi = (): jest.Mocked<UploadsApi> => ({
  createAssetUpload: jest.fn(async (_input: CreateAssetUploadInput) => ({
    asset: asset({ ready: false }),
    uploadUrl: '/dev/storage/upload',
    fields: [{ name: 'key', value: 'pending/a1' }],
    expiresAt: 2,
  })),
  postUpload: jest.fn(async (_u, _f, o) => o?.onProgress?.(1)),
  completeAssetUpload: jest.fn(async (_id: string) => asset({ id: 'a1', ready: true })),
});

const photosApi = (over: Partial<PhotosApi> = {}): jest.Mocked<PhotosApi> =>
  ({
    stream: jest.fn(),
    createPhoto: jest.fn(async (locationId: string) => photo('p1', 100, { locationId })),
    hidePhoto: jest.fn(),
    ...over,
  }) as jest.Mocked<PhotosApi>;

describe('addPhoto', () => {
  const retryDelaysMs = [0, 0];

  it('uploads the file, then adds the asset to the stream', async () => {
    const uploads = uploadsApi();
    const photos = photosApi();
    const order: string[] = [];
    uploads.completeAssetUpload.mockImplementation(async () => {
      order.push('complete');
      return asset({ id: 'a1', ready: true });
    });
    photos.createPhoto.mockImplementation(async (locationId) => {
      order.push('createPhoto');
      return photo('p1', 100, { locationId });
    });
    const onAsset = jest.fn();
    const onSaving = jest.fn(() => order.push('saving'));

    const result = await addPhoto({ uploads, photos }, 'kiama', picked(), { retryDelaysMs, onAsset, onSaving });

    expect(order).toEqual(['complete', 'saving', 'createPhoto']);
    expect(photos.createPhoto).toHaveBeenCalledWith('kiama', 'a1');
    expect(uploads.createAssetUpload).toHaveBeenCalledWith(expect.objectContaining({ locationId: 'kiama' }));
    expect(onAsset).toHaveBeenCalledWith('a1');
    expect(result.id).toBe('p1');
  });

  it('skips the upload on a retry that already has an asset', async () => {
    const uploads = uploadsApi();
    const photos = photosApi();
    await addPhoto({ uploads, photos }, 'kiama', picked(), { assetId: 'a9', retryDelaysMs });
    expect(uploads.createAssetUpload).not.toHaveBeenCalled();
    expect(photos.createPhoto).toHaveBeenCalledWith('kiama', 'a9');
  });

  it('does not add a photo when the upload is rate limited', async () => {
    const uploads = uploadsApi();
    uploads.createAssetUpload.mockRejectedValue(
      new UploadRateLimitedError('You’ve uploaded the most files allowed today'),
    );
    const photos = photosApi();
    await expect(addPhoto({ uploads, photos }, 'kiama', picked(), { retryDelaysMs })).rejects.toThrow(
      'You’ve uploaded the most files allowed today',
    );
    expect(photos.createPhoto).not.toHaveBeenCalled();
  });

  it('reports the unit’s limit when createPhoto is refused, keeping the uploaded asset', async () => {
    const uploads = uploadsApi();
    const photos = photosApi({
      createPhoto: jest.fn(async () => {
        throw new UploadRateLimitedError('This unit has added 100 photos today. Try again tomorrow.');
      }),
    });
    const onAsset = jest.fn();
    const error = await addPhoto({ uploads, photos }, 'kiama', picked(), { retryDelaysMs, onAsset }).catch(
      (e: unknown) => e,
    );
    expect(onAsset).toHaveBeenCalledWith('a1');
    expect(describeFailure(error)).toEqual({
      message: 'This unit has added 100 photos today. Try again tomorrow.',
      retryable: false,
      rateLimited: true,
    });
  });
});

describe('describeFailure', () => {
  it('shows the uploads library’s messages as they are, retryable when trying again could help', () => {
    expect(describeFailure(new UploadNetworkError())).toMatchObject({ retryable: true, rateLimited: false });
    expect(describeFailure(new UnsupportedFormatError())).toMatchObject({ retryable: false });
  });

  it('shows server messages', () => {
    expect(describeFailure(new GraphQLRequestError('Nope', 'BAD_REQUEST'))).toEqual({
      message: 'Nope',
      retryable: true,
      rateLimited: false,
    });
    expect(describeFailure(new GraphQLRequestError('Limit', 'RATE_LIMITED')).rateLimited).toBe(true);
  });

  it('falls back to a generic message', () => {
    expect(describeFailure('weird').message).toBe(GENERIC_FAILURE);
  });
});

describe('pickAndAdd', () => {
  const deps = (over = {}) => ({
    allowed: 5,
    pick: jest.fn(async () => [picked(), picked({ filename: 'IMG_2.jpg' })]),
    add: jest.fn(),
    onError: jest.fn(),
    onRejected: jest.fn(),
    ...over,
  });

  it('limits the picker to what the unit can still take and queues the photos', async () => {
    const d = deps({ allowed: 3 });
    await expect(pickAndAdd('library', d)).resolves.toBe(2);
    expect(d.pick).toHaveBeenCalledWith('library', expect.objectContaining({ limit: 3 }));
    expect(d.add).toHaveBeenCalledWith([expect.any(Object), expect.any(Object)]);
  });

  it('does nothing at the limit', async () => {
    const d = deps({ allowed: 0 });
    await expect(pickAndAdd('camera', d)).resolves.toBe(0);
    expect(d.pick).not.toHaveBeenCalled();
  });

  it('adds nothing when the picker is cancelled', async () => {
    const d = deps({ pick: jest.fn(async () => []) });
    await expect(pickAndAdd('camera', d)).resolves.toBe(0);
    expect(d.add).not.toHaveBeenCalled();
    expect(d.onError).not.toHaveBeenCalled();
  });

  it('passes picker errors on', async () => {
    const error = new PhotoPermissionError('camera', false);
    const d = deps({
      pick: jest.fn(async () => {
        throw error;
      }),
    });
    await expect(pickAndAdd('camera', d)).resolves.toBe(0);
    expect(d.onError).toHaveBeenCalledWith(error);
  });

  it('reports refused files once each while adding the rest', async () => {
    const d = deps({
      pick: jest.fn(async (_s: string, o: { onRejected?: (n: string, e: Error) => void }) => {
        o.onRejected?.('a.png', new UnsupportedFormatError('a.png') as never);
        o.onRejected?.('b.png', new UnsupportedFormatError('b.png') as never);
        return [picked()];
      }),
    });
    await expect(pickAndAdd('files', d)).resolves.toBe(1);
    expect(d.onRejected).toHaveBeenCalledWith(['Only JPEG, HEIC and WebP photos can be added']);
  });
});
