import type { GraphQLRequest } from '@/api/graphql';

import type { OnCallApi, OnCallLocation, OnCallRole, OnCallRoleInput } from './types';

const PERSON = 'id firstName lastName';

const ROLE = `
  id name description phone locationId
  primary { ${PERSON} } secondaries { ${PERSON} }
  membersChangedAt version updatedBy updatedAt
`;

const INPUT_ARGS =
  '$name: String!, $description: String, $phone: String, $primaryPersonId: ID, $secondaryPersonIds: [ID!]';
const INPUT_VALUES =
  'name: $name, description: $description, phone: $phone, primaryPersonId: $primaryPersonId, secondaryPersonIds: $secondaryPersonIds';

// SESLogin's On Call API (`Location.onCallRoles`, `createOnCallRole`, …). See its
// api/README.md "On Call".
export function createOnCallApi(request: GraphQLRequest): OnCallApi {
  return {
    async locations() {
      const data = await request<{
        tallyViewer: { locations: OnCallLocation[]; homeLocationId: string };
      }>('query TallyOnCallLocations { tallyViewer { locations { id name } homeLocationId } }');
      return {
        locations: [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name)),
        homeLocationId: data.tallyViewer.homeLocationId,
      };
    },

    async roles(locationId) {
      const data = await request<{ tallyLocation: { onCallRoles: OnCallRole[] } }>(
        `query TallyOnCallRoles($locationId: ID!) { tallyLocation(id: $locationId) { onCallRoles { ${ROLE} } } }`,
        { locationId },
      );
      return data.tallyLocation.onCallRoles;
    },

    async role(id) {
      const data = await request<{ onCallRole: OnCallRole | null }>(
        `query TallyOnCallRole($id: ID!) { onCallRole(id: $id) { ${ROLE} } }`,
        { id },
      );
      return data.onCallRole;
    },

    async createRole(locationId, input: OnCallRoleInput) {
      const data = await request<{ createOnCallRole: OnCallRole }>(
        `mutation TallyCreateOnCallRole($locationId: ID!, ${INPUT_ARGS}) {
          createOnCallRole(locationId: $locationId, ${INPUT_VALUES}) { ${ROLE} }
        }`,
        { locationId, ...input },
      );
      return data.createOnCallRole;
    },

    async updateRole(id, expectedVersion, input: OnCallRoleInput) {
      const data = await request<{ updateOnCallRole: OnCallRole }>(
        `mutation TallyUpdateOnCallRole($id: ID!, $expectedVersion: Int!, ${INPUT_ARGS}) {
          updateOnCallRole(id: $id, expectedVersion: $expectedVersion, ${INPUT_VALUES}) { ${ROLE} }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateOnCallRole;
    },

    async deleteRole(id) {
      await request('mutation TallyDeleteOnCallRole($id: ID!) { deleteOnCallRole(id: $id) }', { id });
    },
  };
}
