import type { GraphQLRequest } from '@/api/graphql';

import type { ChangeEvent, HistoryApi, HistoryEntityType } from './types';

// The query field that reads one record of each kind.
const ROOT_FIELDS: Record<HistoryEntityType, string> = {
  task: 'task',
  note: 'note',
  document: 'document',
  map_pin: 'mapPin',
  equipment: 'equipment',
  equipment_reservation: 'equipmentReservation',
  calendar_event: 'calendarEvent',
  meeting: 'meeting',
  agenda_item: 'agendaItem',
  checklist: 'checklist',
  on_call_role: 'onCallRole',
  shared_contact: 'sharedContact',
};

const EVENT = `
  id at entityType action label comment actorName isSystem via
  changes { field before after }
  people { id name }
  references { id name }
`;

// The History API: each record type's `history` field.
export function createHistoryApi(request: GraphQLRequest): HistoryApi {
  return {
    async get(entityType, id) {
      const field = ROOT_FIELDS[entityType];
      const data = await request<Record<string, { history: ChangeEvent[] } | null>>(
        `query TallyHistory($id: ID!) { record: ${field}(id: $id) { history { ${EVENT} } } }`,
        { id },
      );
      return data.record?.history ?? null;
    },
  };
}
