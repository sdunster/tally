import type { GraphQLRequest } from '@/api/graphql';

import type { JoinApi } from './types';

const REQUEST = 'locationId locationName createdAt';

// The join API (`tallyViewer.onboarding`, `createMyPerson`, `createMyLocation`,
// `instanceLocations`, `requestToJoinLocation`, `locationJoinCode`, `joinLocationWithCode`;
// see api/src/graphql/membership.rs).
export function createJoinApi(request: GraphQLRequest): JoinApi {
  return {
    async onboarding() {
      const data = await request(
        `query TallyOnboarding {
          tallyViewer {
            onboarding {
              instance { id name joinInstructions }
              person { id name }
              joinRequests { ${REQUEST} }
            }
          }
        }`,
      );
      return data.tallyViewer.onboarding;
    },

    async createPerson(instanceId, name) {
      const data = await request(
        'mutation TallyCreateMyPerson($instanceId: ID!, $name: String!) { createMyPerson(instanceId: $instanceId, name: $name) { id name } }',
        { instanceId, name },
      );
      return data.createMyPerson;
    },

    async createLocation(instanceId, name) {
      const data = await request(
        'mutation TallyCreateMyLocation($instanceId: ID!, $name: String!) { createMyLocation(instanceId: $instanceId, name: $name) { id name } }',
        { instanceId, name },
      );
      return data.createMyLocation;
    },

    async instanceLocations(instanceId) {
      const data = await request(
        'query TallyInstanceLocations($instanceId: ID!) { instanceLocations(instanceId: $instanceId) { id name viewerIsMember viewerHasRequested } }',
        { instanceId },
      );
      return data.instanceLocations;
    },

    async requestToJoin(locationId) {
      const data = await request(
        `mutation TallyRequestToJoin($locationId: ID!) { requestToJoinLocation(locationId: $locationId) { ${REQUEST} } }`,
        { locationId },
      );
      return data.requestToJoinLocation;
    },

    async cancelRequest(locationId) {
      await request(
        'mutation TallyCancelJoinRequest($locationId: ID!) { cancelJoinRequest(locationId: $locationId) }',
        {
          locationId,
        },
      );
    },

    async joinCodePreview(token) {
      const data = await request(
        'query TallyJoinCode($token: String!) { locationJoinCode(token: $token) { locationName instanceName joinInstructions expiresAt } }',
        { token },
      );
      return data.locationJoinCode;
    },

    async joinWithCode(token) {
      const data = await request(
        'mutation TallyJoinWithCode($token: String!) { joinLocationWithCode(token: $token) { id name } }',
        { token },
      );
      return data.joinLocationWithCode;
    },
  };
}
