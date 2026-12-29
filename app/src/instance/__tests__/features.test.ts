import type { GraphQLRequest } from '@/api/graphql';

import { fetchFeatures, parseFeatures } from '../features';

function respond(data: unknown): GraphQLRequest {
  return (async () => data) as unknown as GraphQLRequest;
}

describe('fetchFeatures', () => {
  it('reads the instance’s features', async () => {
    const request = respond({ tallyViewer: { instance: { features: ['WIFI'] } } });
    expect(await fetchFeatures(request)).toEqual(['WIFI']);
  });

  it('has none for a user in no instance', async () => {
    expect(await fetchFeatures(respond({ tallyViewer: { instance: null } }))).toEqual([]);
  });
});

describe('parseFeatures', () => {
  it('drops names it doesn’t know and anything that isn’t a list', () => {
    expect(parseFeatures(['CONTACT_SYNC', 'TELEPORT', 'SIGN_IN'])).toEqual(['SIGN_IN', 'CONTACT_SYNC']);
    expect(parseFeatures('WIFI')).toEqual([]);
    expect(parseFeatures(null)).toEqual([]);
  });
});
