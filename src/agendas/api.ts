import type { GraphQLRequest } from '@/api/graphql';
import { ASSET_FIELDS } from '@/uploads/api';

import type { AgendaItem, AgendaItemPatch, Meeting, MeetingMinutes, MeetingsApi } from './types';

const PERSON = 'id firstName lastName';

// What the meeting lists of each topic; the rest comes with the topic itself.
const ITEM_SUMMARY = `
  id meetingId text presenter { ${PERSON} } presenterId position
  createdBy createdById createdAt version
  taskIds equipmentIds onCallRoleIds photoAssetIds noteIds
`;

// The linked items, by what the topic's Linked section shows of each.
const LINKED = `
  tasks { id title open dueDate assignees { ${PERSON} } }
  equipment { id name status }
  onCallRoles { id name primary { ${PERSON} } }
  photos { ${ASSET_FIELDS} }
  notes { id title }
`;

const ITEM = `${ITEM_SUMMARY} locationId updatedAt updatedBy ${LINKED}`;

const LINK_ARGS =
  '$taskIds: [ID!], $equipmentIds: [ID!], $onCallRoleIds: [ID!], $photoAssetIds: [ID!], $noteIds: [ID!]';
const LINK_VALUES =
  'taskIds: $taskIds, equipmentIds: $equipmentIds, onCallRoleIds: $onCallRoleIds, photoAssetIds: $photoAssetIds, noteIds: $noteIds';

const UPDATE_ITEM = `mutation TallyUpdateAgendaItem($id: ID!, $expectedVersion: Int!, $text: String, $presenterId: ID, ${LINK_ARGS}) {
  updateAgendaItem(id: $id, expectedVersion: $expectedVersion, text: $text, presenterId: $presenterId, ${LINK_VALUES}) {
    ${ITEM}
  }
}`;

const MEETING = `
  id locationId title description startsAt startedAt finishedAt status version
  createdBy updatedBy items { ${ITEM_SUMMARY} }
`;

// SESLogin's Agendas API (`TallyLocation.meetings`, `createMeeting`, …; its api/README.md
// "Agendas"). An update leaves out what it doesn't send, so every field is sent.
export function createMeetingsApi(request: GraphQLRequest): MeetingsApi {
  // A null presenter is left out, which keeps them, as do fields and link lists left out.
  const patch = async (id: string, expectedVersion: number, fields: AgendaItemPatch) => {
    const data = await request<{ updateAgendaItem: AgendaItem }>(UPDATE_ITEM, {
      id,
      expectedVersion,
      ...fields,
      presenterId: fields.presenterId ?? undefined,
    });
    return data.updateAgendaItem;
  };

  return {
    async list(locationId, { startsAfter, startsBefore, newestFirst = false, limit }) {
      const data = await request<{ tallyLocation: { meetings: Meeting[] } }>(
        `query TallyMeetings($locationId: ID!, $startsAfter: Int, $startsBefore: Int, $newestFirst: Boolean!, $limit: Int!) {
          tallyLocation(id: $locationId) {
            meetings(startsAfter: $startsAfter, startsBefore: $startsBefore, newestFirst: $newestFirst, limit: $limit) {
              ${MEETING}
            }
          }
        }`,
        { locationId, startsAfter, startsBefore, newestFirst, limit: limit ?? 50 },
      );
      return data.tallyLocation.meetings;
    },

    async get(id) {
      const data = await request<{ meeting: Meeting | null }>(
        `query TallyMeeting($id: ID!) { meeting(id: $id) { ${MEETING} } }`,
        { id },
      );
      return data.meeting;
    },

    async minutes(id) {
      const data = await request<{ meeting: MeetingMinutes | null }>(
        'query TallyMeetingMinutes($id: ID!) { meeting(id: $id) { id locationId title startsAt status minutes } }',
        { id },
      );
      return data.meeting;
    },

    async create(locationId, input) {
      const data = await request<{ createMeeting: Meeting }>(
        `mutation TallyCreateMeeting($locationId: ID!, $title: String!, $description: String, $startsAt: Int!) {
          createMeeting(locationId: $locationId, title: $title, description: $description, startsAt: $startsAt) {
            ${MEETING}
          }
        }`,
        { locationId, ...input },
      );
      return data.createMeeting;
    },

    async update(id, expectedVersion, input) {
      // An empty description clears it.
      const data = await request<{ updateMeeting: Meeting }>(
        `mutation TallyUpdateMeeting($id: ID!, $expectedVersion: Int!, $title: String, $description: String, $startsAt: Int) {
          updateMeeting(id: $id, expectedVersion: $expectedVersion, title: $title, description: $description, startsAt: $startsAt) {
            ${MEETING}
          }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateMeeting;
    },

    async remove(id) {
      await request('mutation TallyDeleteMeeting($id: ID!) { deleteMeeting(id: $id) }', { id });
    },

    async start(id, expectedVersion) {
      const data = await request<{ startMeeting: Meeting }>(
        `mutation TallyStartMeeting($id: ID!, $expectedVersion: Int!) {
          startMeeting(id: $id, expectedVersion: $expectedVersion) { ${MEETING} }
        }`,
        { id, expectedVersion },
      );
      return data.startMeeting;
    },

    async finish(id, expectedVersion) {
      const data = await request<{ finishMeeting: Meeting }>(
        `mutation TallyFinishMeeting($id: ID!, $expectedVersion: Int!) {
          finishMeeting(id: $id, expectedVersion: $expectedVersion) { ${MEETING} }
        }`,
        { id, expectedVersion },
      );
      return data.finishMeeting;
    },

    async getItem(id) {
      const data = await request<{ agendaItem: AgendaItem | null }>(
        `query TallyAgendaItem($id: ID!) { agendaItem(id: $id) { ${ITEM} } }`,
        { id },
      );
      return data.agendaItem;
    },

    async createItem(meetingId, input) {
      // No presenter means the caller; link lists left out mean none.
      const data = await request<{ createAgendaItem: AgendaItem }>(
        `mutation TallyCreateAgendaItem($meetingId: ID!, $text: String!, $presenterId: ID, ${LINK_ARGS}) {
          createAgendaItem(meetingId: $meetingId, text: $text, presenterId: $presenterId, ${LINK_VALUES}) {
            ${ITEM}
          }
        }`,
        { meetingId, ...input, presenterId: input.presenterId ?? undefined },
      );
      return data.createAgendaItem;
    },

    async updateItem(id, expectedVersion, input) {
      return patch(id, expectedVersion, input);
    },

    patchItem: (id, expectedVersion, fields) => patch(id, expectedVersion, fields),

    async removeItem(id) {
      await request('mutation TallyDeleteAgendaItem($id: ID!) { deleteAgendaItem(id: $id) }', { id });
    },

    async reorderItems(meetingId, itemIds) {
      await request(
        `mutation TallyReorderAgendaItems($meetingId: ID!, $itemIds: [ID!]!) {
          reorderAgendaItems(meetingId: $meetingId, itemIds: $itemIds) { id }
        }`,
        { meetingId, itemIds },
      );
    },
  };
}
