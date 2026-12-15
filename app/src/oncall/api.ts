import type { GraphQLRequest } from '@/api/graphql';

import { partyInput } from '@/parties/logic';
import { PARTY_FIELDS } from '@/parties/types';

import type { OnCallApi, OnCallRole, OnCallRoleInput } from './types';

export const ROLE_FIELDS = `
  id name description phone locationId
  primary: primaryParty { ${PARTY_FIELDS} } secondaries: secondaryParties { ${PARTY_FIELDS} }
  membersChangedAt notes { id title } noteIds documents { id title kind } documentIds version updatedBy updatedAt
`;

const INPUT_ARGS =
  '$name: String!, $description: String, $phone: String, $primaryParty: PartyInput, $secondaryParties: [PartyInput!], $noteIds: [ID!], $documentIds: [ID!]';
const INPUT_VALUES =
  'name: $name, description: $description, phone: $phone, primaryParty: $primaryParty, secondaryParties: $secondaryParties, noteIds: $noteIds, documentIds: $documentIds';

// A role's input as the mutations' variables: the people as `PartyInput`s.
function variables({ primary, secondaries, ...rest }: OnCallRoleInput) {
  return {
    ...rest,
    primaryParty: primary ? partyInput(primary) : null,
    secondaryParties: secondaries.map(partyInput),
  };
}

// The On Call API (`Location.onCallRoles`, `createOnCallRole`, …).
export function createOnCallApi(request: GraphQLRequest): OnCallApi {
  return {
    async roles(locationId) {
      const data = await request<{ tallyLocation: { onCallRoles: OnCallRole[] } }>(
        `query TallyOnCallRoles($locationId: ID!) { tallyLocation(id: $locationId) { onCallRoles { ${ROLE_FIELDS} } } }`,
        { locationId },
      );
      return data.tallyLocation.onCallRoles;
    },

    async role(id) {
      const data = await request<{ onCallRole: OnCallRole | null }>(
        `query TallyOnCallRole($id: ID!) { onCallRole(id: $id) { ${ROLE_FIELDS} } }`,
        { id },
      );
      return data.onCallRole;
    },

    async createRole(locationId, input: OnCallRoleInput) {
      const data = await request<{ createOnCallRole: OnCallRole }>(
        `mutation TallyCreateOnCallRole($locationId: ID!, ${INPUT_ARGS}) {
          createOnCallRole(locationId: $locationId, ${INPUT_VALUES}) { ${ROLE_FIELDS} }
        }`,
        { locationId, ...variables(input) },
      );
      return data.createOnCallRole;
    },

    async updateRole(id, expectedVersion, input: OnCallRoleInput) {
      const data = await request<{ updateOnCallRole: OnCallRole }>(
        `mutation TallyUpdateOnCallRole($id: ID!, $expectedVersion: Int!, ${INPUT_ARGS}) {
          updateOnCallRole(id: $id, expectedVersion: $expectedVersion, ${INPUT_VALUES}) { ${ROLE_FIELDS} }
        }`,
        { id, expectedVersion, ...variables(input) },
      );
      return data.updateOnCallRole;
    },

    async deleteRole(id) {
      await request('mutation TallyDeleteOnCallRole($id: ID!) { deleteOnCallRole(id: $id) }', { id });
    },
  };
}
