import type { GraphQLRequest } from '@/api/graphql';

import type { Checklist, ChecklistInput, ChecklistRun, ChecklistRunSummary, ChecklistsApi } from './types';

export const CHECKLIST_FIELDS = 'id name description locationId items version createdBy updatedAt updatedBy';

const RUN_SUMMARY =
  'id checklistId name locationId itemCount checkedCount startedAt startedBy finished finishedAt finishedBy';

const RUN = `${RUN_SUMMARY} items { index text checked checkedAt checkedBy }`;

// The Checklists API (`Location.checklists`, `createChecklist`, `startChecklist`, …).
export function createChecklistsApi(request: GraphQLRequest): ChecklistsApi {
  return {
    async checklists(locationId) {
      const data = await request<{ tallyLocation: { checklists: Checklist[] } }>(
        `query TallyChecklists($locationId: ID!) { tallyLocation(id: $locationId) { checklists { ${CHECKLIST_FIELDS} } } }`,
        { locationId },
      );
      return data.tallyLocation.checklists;
    },

    async checklist(id) {
      const data = await request<{ checklist: Checklist | null }>(
        `query TallyChecklist($id: ID!) { checklist(id: $id) { ${CHECKLIST_FIELDS} } }`,
        { id },
      );
      return data.checklist;
    },

    async createChecklist(locationId, input: ChecklistInput) {
      const data = await request<{ createChecklist: Checklist }>(
        `mutation TallyCreateChecklist($locationId: ID!, $name: String!, $description: String, $items: [String!]!) {
          createChecklist(locationId: $locationId, name: $name, description: $description, items: $items) { ${CHECKLIST_FIELDS} }
        }`,
        { locationId, ...input },
      );
      return data.createChecklist;
    },

    async updateChecklist(id, expectedVersion, input: ChecklistInput) {
      const data = await request<{ updateChecklist: Checklist }>(
        `mutation TallyUpdateChecklist($id: ID!, $expectedVersion: Int!, $name: String!, $description: String, $items: [String!]!) {
          updateChecklist(id: $id, expectedVersion: $expectedVersion, name: $name, description: $description, items: $items) { ${CHECKLIST_FIELDS} }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateChecklist;
    },

    async deleteChecklist(id) {
      await request('mutation TallyDeleteChecklist($id: ID!) { deleteChecklist(id: $id) }', { id });
    },

    async runs(locationId, state, filter = {}) {
      const data = await request<{ tallyLocation: { checklistRuns: ChecklistRunSummary[] } }>(
        `query TallyChecklistRuns($locationId: ID!, $state: ChecklistRunState!, $checklistId: ID, $startedBefore: Int, $limit: Int!) {
          tallyLocation(id: $locationId) {
            checklistRuns(state: $state, checklistId: $checklistId, startedBefore: $startedBefore, limit: $limit) { ${RUN_SUMMARY} }
          }
        }`,
        { locationId, state, ...filter, limit: filter.limit ?? 50 },
      );
      return data.tallyLocation.checklistRuns;
    },

    async run(id) {
      const data = await request<{ checklistRun: ChecklistRun | null }>(
        `query TallyChecklistRun($id: ID!) { checklistRun(id: $id) { ${RUN} } }`,
        { id },
      );
      return data.checklistRun;
    },

    async startChecklist(checklistId) {
      const data = await request<{ startChecklist: ChecklistRun }>(
        `mutation TallyStartChecklist($checklistId: ID!) { startChecklist(checklistId: $checklistId) { ${RUN} } }`,
        { checklistId },
      );
      return data.startChecklist;
    },

    async setRunItem(id, index, checked) {
      const data = await request<{ setChecklistRunItem: ChecklistRun }>(
        `mutation TallySetChecklistRunItem($id: ID!, $index: Int!, $checked: Boolean!) {
          setChecklistRunItem(id: $id, index: $index, checked: $checked) { ${RUN} }
        }`,
        { id, index, checked },
      );
      return data.setChecklistRunItem;
    },

    async finishRun(id) {
      const data = await request<{ finishChecklistRun: ChecklistRun }>(
        `mutation TallyFinishChecklistRun($id: ID!) { finishChecklistRun(id: $id) { ${RUN} } }`,
        { id },
      );
      return data.finishChecklistRun;
    },

    async deleteRun(id) {
      await request('mutation TallyDeleteChecklistRun($id: ID!) { deleteChecklistRun(id: $id) }', { id });
    },
  };
}
