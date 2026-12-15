import type { GraphQLRequest } from '@/api/graphql';
import { partyInput } from '@/parties/logic';
import { PARTY_FIELDS } from '@/parties/types';
import { ASSET_FIELDS } from '@/uploads/api';

import type {
  AgendaItem,
  AgendaItemInput,
  AgendaItemPatch,
  Meeting,
  MeetingDetail,
  MeetingMinutes,
  MeetingsApi,
} from './types';

const PARTY = PARTY_FIELDS;

// What the list of meetings has of each topic; the rest comes with the meeting itself.
const ITEM_SUMMARY = `
  id meetingId text presenter: presenterParty { ${PARTY} } presenterId position
  createdBy createdById createdAt version
  taskIds equipmentIds onCallRoleIds photoAssetIds noteIds documentIds calendarEventIds reservationIds
`;

// The linked items, by what the meeting's screen shows of each.
const LINKED = `
  tasks { id title open dueDate assignees: assigneeParties { ${PARTY} } }
  equipment { id name status }
  onCallRoles { id name primary: primaryParty { ${PARTY} } }
  photos { ${ASSET_FIELDS} }
  notes { id title }
  documents { id title kind }
  calendarEvents { startTime endTime startDate endDate event { id title } }
  reservations { id startTime endTime reservedFor equipment { name } }
`;

const ITEM = `${ITEM_SUMMARY} locationId updatedAt updatedBy ${LINKED}`;

const LINK_ARGS =
  '$taskIds: [ID!], $equipmentIds: [ID!], $onCallRoleIds: [ID!], $photoAssetIds: [ID!], $noteIds: [ID!], $documentIds: [ID!], $calendarEventIds: [ID!], $reservationIds: [ID!]';
const LINK_VALUES =
  'taskIds: $taskIds, equipmentIds: $equipmentIds, onCallRoleIds: $onCallRoleIds, photoAssetIds: $photoAssetIds, noteIds: $noteIds, documentIds: $documentIds, calendarEventIds: $calendarEventIds, reservationIds: $reservationIds';

const UPDATE_ITEM = `mutation TallyUpdateAgendaItem($id: ID!, $expectedVersion: Int!, $text: String, $presenterParty: PartyInput, $noPresenter: Boolean, ${LINK_ARGS}) {
  updateAgendaItem(id: $id, expectedVersion: $expectedVersion, text: $text, presenterParty: $presenterParty, noPresenter: $noPresenter, ${LINK_VALUES}) {
    ${ITEM}
  }
}`;

const MEETING_FIELDS = `
  id locationId title description startsAt startedAt finishedAt status version
  createdBy updatedBy
`;
const MEETING = `${MEETING_FIELDS} items { ${ITEM_SUMMARY} }`;
// With what every topic links, which the API looks up: only for the meeting's own screen.
const MEETING_DETAIL = `${MEETING_FIELDS} items { ${ITEM} }`;

// A topic's fields as the mutations' variables: the presenter as a `PartyInput`, or
// `noPresenter` for nobody; neither when it is left out.
function variables<T extends Partial<AgendaItemInput>>({ presenter, ...rest }: T) {
  if (presenter === null) return { ...rest, noPresenter: true };
  return { ...rest, presenterParty: presenter && partyInput(presenter) };
}

// The Agendas API (`TallyLocation.meetings`, `createMeeting`, …). An update leaves out what it doesn't send, so every field is sent.
export function createMeetingsApi(request: GraphQLRequest): MeetingsApi {
  // Fields and link lists left out are kept.
  const patch = async (id: string, expectedVersion: number, fields: AgendaItemPatch) => {
    const data = await request<{ updateAgendaItem: AgendaItem }>(UPDATE_ITEM, {
      id,
      expectedVersion,
      ...variables(fields),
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
      const data = await request<{ meeting: MeetingDetail | null }>(
        `query TallyMeeting($id: ID!) { meeting(id: $id) { ${MEETING_DETAIL} } }`,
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
        `mutation TallyUpdateMeeting($id: ID!, $expectedVersion: Int!, $title: String, $description: String, $startsAt: Int, $startedAt: Int, $finishedAt: Int) {
          updateMeeting(id: $id, expectedVersion: $expectedVersion, title: $title, description: $description, startsAt: $startsAt, startedAt: $startedAt, finishedAt: $finishedAt) {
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
      const data = await request<{ startMeeting: MeetingDetail }>(
        `mutation TallyStartMeeting($id: ID!, $expectedVersion: Int!) {
          startMeeting(id: $id, expectedVersion: $expectedVersion) { ${MEETING_DETAIL} }
        }`,
        { id, expectedVersion },
      );
      return data.startMeeting;
    },

    async finish(id, expectedVersion) {
      const data = await request<{ finishMeeting: MeetingDetail }>(
        `mutation TallyFinishMeeting($id: ID!, $expectedVersion: Int!) {
          finishMeeting(id: $id, expectedVersion: $expectedVersion) { ${MEETING_DETAIL} }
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
      // A presenter left out means the caller; link lists left out mean none.
      const data = await request<{ createAgendaItem: AgendaItem }>(
        `mutation TallyCreateAgendaItem($meetingId: ID!, $text: String!, $presenterParty: PartyInput, $noPresenter: Boolean, ${LINK_ARGS}) {
          createAgendaItem(meetingId: $meetingId, text: $text, presenterParty: $presenterParty, noPresenter: $noPresenter, ${LINK_VALUES}) {
            ${ITEM}
          }
        }`,
        { meetingId, ...variables(input) },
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
