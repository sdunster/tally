import { GraphQLRequestError, type GraphQLRequest } from '@/api/graphql';
import { UploadRateLimitedError } from '@/uploads/errors';

import { createPhotosApi } from '../api';
import { photo } from '../testing/fixtures';

jest.mock('@/api/config', () => ({ apiConfig: { graphqlUrl: 'https://api.example.com/graphql' } }));

describe('createPhotosApi', () => {
  const fake = (result: unknown) => jest.fn(async () => result) as unknown as jest.MockedFunction<GraphQLRequest>;

  it('reads a page of the stream with the remaining count', async () => {
    const p = photo('p1', 100);
    const request = fake({
      tallyLocation: {
        photoUploadsRemainingToday: 42,
        photos: { nodes: [p], endCursor: 'c1', hasNextPage: true },
      },
    });
    const page = await createPhotosApi(request).stream('kiama', 60, 'c0');
    expect(page).toEqual({ nodes: [p], endCursor: 'c1', hasNextPage: true, uploadsRemainingToday: 42 });

    const [query, variables] = request.mock.calls[0];
    expect(query).toContain('tallyLocation(id: $locationId)');
    expect(query).toContain('photoUploadsRemainingToday');
    expect(query).toContain('photos(first: $first, after: $after)');
    expect(query).toContain('nodes {');
    expect(query).toContain('endCursor hasNextPage');
    // The asset is selected with the shared fields, URLs aliased per variant.
    expect(query).toContain('asset {');
    expect(query).toContain('thumbUrl: url(variant: THUMB)');
    expect(query).toContain('displayUrl: url(variant: DISPLAY)');
    expect(query).toContain('fullUrl: url(variant: FULL)');
    expect(query).toContain('sortTime');
    expect(variables).toEqual({ locationId: 'kiama', first: 60, after: 'c0' });
  });

  it('sends a null cursor for the first page', async () => {
    const request = fake({
      tallyLocation: { photoUploadsRemainingToday: 1, photos: { nodes: [], endCursor: null, hasNextPage: false } },
    });
    await createPhotosApi(request).stream('kiama', 60);
    expect(request.mock.calls[0][1]).toEqual({ locationId: 'kiama', first: 60, after: null });
  });

  it('creates a photo from an asset', async () => {
    const p = photo('p1', 100);
    const request = fake({ createPhoto: p });
    await expect(createPhotosApi(request).createPhoto('kiama', 'asset-1')).resolves.toEqual(p);
    const [query, variables] = request.mock.calls[0];
    expect(query).toContain('mutation TallyCreatePhoto($locationId: ID!, $assetId: ID!)');
    expect(query).toContain('createPhoto(locationId: $locationId, assetId: $assetId)');
    expect(variables).toEqual({ locationId: 'kiama', assetId: 'asset-1' });
  });

  it('turns RATE_LIMITED into an error with the server’s message', async () => {
    const request = jest.fn(async () => {
      throw new GraphQLRequestError('This unit has added 100 photos today. Try again tomorrow.', 'RATE_LIMITED');
    }) as unknown as GraphQLRequest;
    const error = await createPhotosApi(request)
      .createPhoto('kiama', 'asset-1')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UploadRateLimitedError);
    expect((error as Error).message).toBe('This unit has added 100 photos today. Try again tomorrow.');
  });

  it('leaves other errors alone', async () => {
    const boom = new GraphQLRequestError('Forbidden', 'FORBIDDEN');
    const request = jest.fn(async () => {
      throw boom;
    }) as unknown as GraphQLRequest;
    await expect(createPhotosApi(request).createPhoto('kiama', 'a')).rejects.toBe(boom);
  });

  it('hides a photo by id', async () => {
    const p = photo('p1', 100);
    const request = fake({ hidePhoto: p });
    await expect(createPhotosApi(request).hidePhoto('p1')).resolves.toEqual(p);
    const [query, variables] = request.mock.calls[0];
    expect(query).toContain('mutation TallyHidePhoto($id: ID!)');
    expect(query).toContain('hidePhoto(id: $id)');
    expect(variables).toEqual({ id: 'p1' });
  });
});
