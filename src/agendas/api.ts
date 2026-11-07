import type { GraphQLRequest } from '@/api/graphql';

import type { AgendaItem, Meeting, MeetingsApi } from './types';

const PERSON = 'id firstName lastName';

// What the meeting lists of each topic; the rest comes with the topic itself.
const ITEM_SUMMARY = `
  id meetingId text presenter { ${PERSON} } presenterId position
  createdBy createdById createdAt version
`;

const ITEM = `${ITEM_SUMMARY} locationId updatedAt updatedBy`;

const MEETING = `
  id locationId title description startsAt startedAt finishedAt status version
  createdBy updatedBy items { ${ITEM_SUMMARY} }
`;

// SESLogin's Agendas API (`TallyLocation.meetings`, `createMeeting`, …; its api/README.md
// "Agendas"). An update leaves out what it doesn't send, so every field is sent.
export function createMeetingsApi(request: GraphQLRequest): MeetingsApi {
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
      // No presenter means the caller.
      const data = await request<{ createAgendaItem: AgendaItem }>(
        `mutation TallyCreateAgendaItem($meetingId: ID!, $text: String!, $presenterId: ID) {
          createAgendaItem(meetingId: $meetingId, text: $text, presenterId: $presenterId) {
            ${ITEM}
          }
        }`,
        { meetingId, ...input, presenterId: input.presenterId ?? undefined },
      );
      return data.createAgendaItem;
    },

    async updateItem(id, expectedVersion, input) {
      // A null presenter is left out, which keeps them.
      const data = await request<{ updateAgendaItem: AgendaItem }>(
        `mutation TallyUpdateAgendaItem($id: ID!, $expectedVersion: Int!, $text: String, $presenterId: ID) {
          updateAgendaItem(id: $id, expectedVersion: $expectedVersion, text: $text, presenterId: $presenterId) {
            ${ITEM}
          }
        }`,
        { id, expectedVersion, ...input, presenterId: input.presenterId ?? undefined },
      );
      return data.updateAgendaItem;
    },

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
