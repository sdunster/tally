import type { GraphQLRequest } from '@/api/graphql';

import type { SharedContact, SharedContactInput, SharedContactsApi } from './types';

const CONTACT = `
  id name description phone phoneCanSms email statewide locationId
  viewerCanEdit version updatedBy updatedAt
`;

const INPUT_ARGS = '$name: String!, $description: String, $phone: String, $phoneCanSms: Boolean, $email: String';
const INPUT_VALUES = 'name: $name, description: $description, phone: $phone, phoneCanSms: $phoneCanSms, email: $email';

// SESLogin's shared contacts API (`sharedContact`, `createSharedContact`, …). See its
// api/README.md "Shared contacts". The lists come from the offline sync instead.
export function createSharedContactsApi(request: GraphQLRequest): SharedContactsApi {
  return {
    async canEditState() {
      const data = await request<{ tallyViewer: { isSuper: boolean } }>(
        'query TallySharedContactsViewer { tallyViewer { isSuper } }',
      );
      return data.tallyViewer.isSuper;
    },

    async contact(id) {
      const data = await request<{ sharedContact: SharedContact | null }>(
        `query TallySharedContact($id: ID!) { sharedContact(id: $id) { ${CONTACT} } }`,
        { id },
      );
      return data.sharedContact;
    },

    async createContact(locationId, input: SharedContactInput) {
      const data = await request<{ createSharedContact: SharedContact }>(
        `mutation TallyCreateSharedContact($locationId: ID, ${INPUT_ARGS}) {
          createSharedContact(locationId: $locationId, ${INPUT_VALUES}) { ${CONTACT} }
        }`,
        { locationId, ...input },
      );
      return data.createSharedContact;
    },

    async updateContact(id, expectedVersion, input: SharedContactInput) {
      const data = await request<{ updateSharedContact: SharedContact }>(
        `mutation TallyUpdateSharedContact($id: ID!, $expectedVersion: Int!, ${INPUT_ARGS}) {
          updateSharedContact(id: $id, expectedVersion: $expectedVersion, ${INPUT_VALUES}) { ${CONTACT} }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateSharedContact;
    },

    async deleteContact(id) {
      await request('mutation TallyDeleteSharedContact($id: ID!) { deleteSharedContact(id: $id) }', { id });
    },
  };
}
