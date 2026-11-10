import type { GraphQLRequest } from '@/api/graphql';

import type { LocateApi, LocationShare, SharedPosition } from './types';

const SHARE = `
  id name isMine locationId location { id name }
  latitude longitude accuracy altitude altitudeAccuracy heading speed
  recordedAt updatedAt intervalSeconds startedAt endsAt visibleUntil active
`;

const POSITION_TYPE = 'LocationSharePositionInput!';

// SESLogin's Locate API (`Location.locationShares`, `startLocationShare`, …). See its
// api/README.md "Locate".
export function createLocateApi(request: GraphQLRequest): LocateApi {
  return {
    async locationShares(locationId) {
      const data = await request<{ tallyLocation: { locationShares: LocationShare[] } }>(
        `query TallyLocationShares($locationId: ID!) { tallyLocation(id: $locationId) { locationShares { ${SHARE} } } }`,
        { locationId },
      );
      return data.tallyLocation.locationShares;
    },

    async myLocationShare() {
      const data = await request<{ myLocationShare: LocationShare | null }>(
        `query TallyMyLocationShare { myLocationShare { ${SHARE} } }`,
      );
      return data.myLocationShare;
    },

    async startLocationShare(locationId, durationMinutes, intervalSeconds, position: SharedPosition) {
      const data = await request<{ startLocationShare: LocationShare }>(
        `mutation TallyStartLocationShare($locationId: ID!, $durationMinutes: Int!, $intervalSeconds: Int!, $position: ${POSITION_TYPE}) {
          startLocationShare(locationId: $locationId, durationMinutes: $durationMinutes, intervalSeconds: $intervalSeconds, position: $position) { ${SHARE} }
        }`,
        { locationId, durationMinutes, intervalSeconds, position },
      );
      return data.startLocationShare;
    },

    async updateLocationShare(position: SharedPosition) {
      const data = await request<{ updateLocationShare: LocationShare }>(
        `mutation TallyUpdateLocationShare($position: ${POSITION_TYPE}) { updateLocationShare(position: $position) { ${SHARE} } }`,
        { position },
      );
      return data.updateLocationShare;
    },

    async stopLocationShare() {
      const data = await request<{ stopLocationShare: boolean }>(
        'mutation TallyStopLocationShare { stopLocationShare }',
      );
      return data.stopLocationShare;
    },
  };
}
