import type { GraphQLRequest } from '@/api/graphql';
import { ENVIRONMENTS } from '@/auth/environment';

import { ALL_FEATURES, fetchFeatures, parseFeatures } from '../features';

const prod = ENVIRONMENTS.find((e) => e.id === 'prod')!;
const seslogin = ENVIRONMENTS.find((e) => e.id === 'seslogin')!;

function respond(data: unknown): GraphQLRequest {
  return (async () => data) as GraphQLRequest;
}

describe('fetchFeatures', () => {
  it('reads the instance’s features on prod', async () => {
    const request = respond({ tallyViewer: { instance: { features: ['WIFI'] } } });
    expect(await fetchFeatures(request, prod)).toEqual(['WIFI']);
  });

  it('has none for a user in no instance', async () => {
    expect(await fetchFeatures(respond({ tallyViewer: { instance: null } }), prod)).toEqual([]);
  });

  it('has everything on SESLogin, without asking', async () => {
    const request = jest.fn();
    expect(await fetchFeatures(request as unknown as GraphQLRequest, seslogin)).toEqual(ALL_FEATURES);
    expect(request).not.toHaveBeenCalled();
  });
});

describe('parseFeatures', () => {
  it('drops names it doesn’t know and anything that isn’t a list', () => {
    expect(parseFeatures(['CONTACT_SYNC', 'TELEPORT', 'SIGN_IN'])).toEqual(['SIGN_IN', 'CONTACT_SYNC']);
    expect(parseFeatures('WIFI')).toEqual([]);
    expect(parseFeatures(null)).toEqual([]);
  });
});
