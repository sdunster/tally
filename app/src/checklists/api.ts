import type { GraphQLRequest } from '@/api/graphql';

import type { Checklist, ChecklistInput, ChecklistsApi } from './types';

const CHECKLIST = 'id name description locationId items version createdBy updatedAt updatedBy';

// The Checklists API (`Location.checklists`, `createChecklist`, …).
export function createChecklistsApi(request: GraphQLRequest): ChecklistsApi {
  return {
    async checklists(locationId) {
      const data = await request<{ tallyLocation: { checklists: Checklist[] } }>(
        `query TallyChecklists($locationId: ID!) { tallyLocation(id: $locationId) { checklists { ${CHECKLIST} } } }`,
        { locationId },
      );
      return data.tallyLocation.checklists;
    },

    async checklist(id) {
      const data = await request<{ checklist: Checklist | null }>(
        `query TallyChecklist($id: ID!) { checklist(id: $id) { ${CHECKLIST} } }`,
        { id },
      );
      return data.checklist;
    },

    async createChecklist(locationId, input: ChecklistInput) {
      const data = await request<{ createChecklist: Checklist }>(
        `mutation TallyCreateChecklist($locationId: ID!, $name: String!, $description: String, $items: [String!]!) {
          createChecklist(locationId: $locationId, name: $name, description: $description, items: $items) { ${CHECKLIST} }
        }`,
        { locationId, ...input },
      );
      return data.createChecklist;
    },

    async updateChecklist(id, expectedVersion, input: ChecklistInput) {
      const data = await request<{ updateChecklist: Checklist }>(
        `mutation TallyUpdateChecklist($id: ID!, $expectedVersion: Int!, $name: String!, $description: String, $items: [String!]!) {
          updateChecklist(id: $id, expectedVersion: $expectedVersion, name: $name, description: $description, items: $items) { ${CHECKLIST} }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateChecklist;
    },

    async deleteChecklist(id) {
      await request('mutation TallyDeleteChecklist($id: ID!) { deleteChecklist(id: $id) }', { id });
    },
  };
}
