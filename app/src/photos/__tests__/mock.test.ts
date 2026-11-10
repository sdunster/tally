import { mockPhotosApi } from '@/mocks/photos';
import { mockUploadsApi } from '@/mocks/uploads';
import { UploadRateLimitedError } from '@/uploads/errors';

jest.mock('@/api/config', () => ({ apiConfig: { graphqlUrl: 'https://api.example.com/graphql' } }));

// A ready mock asset, as the mock upload flow makes one.
async function readyAsset() {
  const upload = await mockUploadsApi.createAssetUpload({
    locationId: 'kiama',
    contentType: 'image/jpeg',
    byteSize: 10,
  });
  await mockUploadsApi.postUpload(upload, { uri: 'data:image/png;base64,AAAA', name: 'a.jpg', type: 'image/jpeg' });
  return mockUploadsApi.completeAssetUpload(upload.asset.id);
}

describe('mockPhotosApi', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick'] }));
  afterEach(() => jest.useRealTimers());
  const settle = async <T>(p: Promise<T>) => {
    await jest.runAllTimersAsync();
    return p;
  };

  it('lists a unit’s unexpired photos newest first, in pages', async () => {
    const first = await settle(mockPhotosApi.stream('kiama', 4));
    expect(first.nodes).toHaveLength(4);
    expect(first.hasNextPage).toBe(true);
    const times = first.nodes.map((p) => p.sortTime);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(first.nodes.every((p) => p.locationId === 'kiama')).toBe(true);

    const rest = await settle(mockPhotosApi.stream('kiama', 100, first.endCursor));
    expect(rest.hasNextPage).toBe(false);
    expect(rest.endCursor).toBeNull();
    expect(new Set([...first.nodes, ...rest.nodes].map((p) => p.id)).size).toBe(first.nodes.length + rest.nodes.length);
    // Within 30 days.
    for (const p of [...first.nodes, ...rest.nodes]) {
      expect(p.expiresAt).toBeGreaterThan(Date.now() / 1000);
    }
  });

  it('adds a photo to the stream, using one of the day’s 100', async () => {
    const before = await settle(mockPhotosApi.stream('ku-ring-gai', 100));
    const added = await settle(mockPhotosApi.createPhoto('ku-ring-gai', (await settle(readyAsset())).id));
    expect(added.expiresAt - added.createdAt).toBe(30 * 86400);
    const after = await settle(mockPhotosApi.stream('ku-ring-gai', 100));
    expect(after.nodes.map((p) => p.id)).toContain(added.id);
    expect(after.uploadsRemainingToday).toBe(before.uploadsRemainingToday - 1);
  });

  it('refuses the 101st photo of the day', async () => {
    let error: unknown;
    for (let i = 0; i < 101 && !error; i++) {
      const a = await settle(readyAsset());
      error = await settle(
        mockPhotosApi.createPhoto('kiama', a.id).then(
          () => undefined,
          (e: unknown) => e,
        ),
      );
    }
    expect(error).toBeInstanceOf(UploadRateLimitedError);
    expect((await settle(mockPhotosApi.stream('kiama', 1))).uploadsRemainingToday).toBe(0);
  });

  it('refuses an asset that is not ready', async () => {
    await expect(settle(mockPhotosApi.createPhoto('kiama', 'nope').catch((e: unknown) => e))).resolves.toBeInstanceOf(
      Error,
    );
  });

  it('hides a photo for everyone, leaving it for at most 7 more days', async () => {
    const { nodes } = await settle(mockPhotosApi.stream('ku-ring-gai', 100));
    const target = nodes[nodes.length - 1];
    const hidden = await settle(mockPhotosApi.hidePhoto(target.id));
    expect(hidden.expiresAt).toBeLessThanOrEqual(Date.now() / 1000 + 7 * 86400 + 1);
    const after = await settle(mockPhotosApi.stream('ku-ring-gai', 100));
    expect(after.nodes.map((p) => p.id)).not.toContain(target.id);
    await expect(settle(mockPhotosApi.hidePhoto(target.id).catch((e: unknown) => e))).resolves.toBeInstanceOf(Error);
  });
});
