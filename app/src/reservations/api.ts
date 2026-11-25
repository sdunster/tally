import type { GraphQLRequest } from '@/api/graphql';
import { partyInput } from '@/parties/logic';
import { PARTY_FIELDS } from '@/parties/types';

import type { ReservableEquipment, Reservation, ReservationConflict, ReservationsApi } from './types';

const EQUIPMENT = 'id type name status';

const RESERVATION = `
  id locationId startTime endTime equipmentIds equipment { ${EQUIPMENT} }
  reservedFor reservedForMemberIds reservedForParties { ${PARTY_FIELDS} }
  reservedForViewer description version
  createdBy updatedBy createdAt updatedAt
`;

const CONFLICT = 'id startTime endTime reservedFor equipment { id name }';

// The equipment reservations API (`Location.equipmentReservations`,
// `createEquipmentReservation`, …).
export function createReservationsApi(request: GraphQLRequest): ReservationsApi {
  return {
    async list(locationId, endingAfter) {
      const data = await request<{ tallyLocation: { equipmentReservations: Reservation[] } }>(
        `query TallyReservations($locationId: ID!, $endingAfter: Int) {
          tallyLocation(id: $locationId) { equipmentReservations(endingAfter: $endingAfter) { ${RESERVATION} } }
        }`,
        { locationId, endingAfter: endingAfter ?? null },
      );
      return data.tallyLocation.equipmentReservations;
    },

    async equipment(locationId) {
      const data = await request<{ tallyLocation: { equipment: ReservableEquipment[] } }>(
        `query TallyReservableEquipment($locationId: ID!) { tallyLocation(id: $locationId) { equipment { ${EQUIPMENT} } } }`,
        { locationId },
      );
      return data.tallyLocation.equipment;
    },

    async get(id) {
      const data = await request<{ equipmentReservation: Reservation | null }>(
        `query TallyReservation($id: ID!) { equipmentReservation(id: $id) { ${RESERVATION} } }`,
        { id },
      );
      return data.equipmentReservation;
    },

    async conflicts(locationId, equipmentIds, startTime, endTime, excludeId) {
      const data = await request<{ tallyLocation: { equipmentReservationConflicts: ReservationConflict[] } }>(
        `query TallyReservationConflicts(
          $locationId: ID!, $equipmentIds: [ID!]!, $startTime: Int!, $endTime: Int!, $excludeId: ID
        ) {
          tallyLocation(id: $locationId) {
            equipmentReservationConflicts(
              equipmentIds: $equipmentIds, startTime: $startTime, endTime: $endTime, excludeId: $excludeId
            ) { ${CONFLICT} }
          }
        }`,
        { locationId, equipmentIds, startTime, endTime, excludeId: excludeId ?? null },
      );
      return data.tallyLocation.equipmentReservationConflicts;
    },

    async create(locationId, input) {
      const data = await request<{ createEquipmentReservation: Reservation }>(
        `mutation TallyCreateReservation(
          $locationId: ID!, $equipmentIds: [ID!]!, $startTime: Int!, $endTime: Int!,
          $reservedForParties: [PartyInput!], $description: String
        ) {
          createEquipmentReservation(
            locationId: $locationId, equipmentIds: $equipmentIds, startTime: $startTime, endTime: $endTime,
            reservedForParties: $reservedForParties, description: $description
          ) { ${RESERVATION} }
        }`,
        {
          locationId,
          ...input,
          reservedForParties: (input.reservedForParties ?? []).map(partyInput),
        },
      );
      return data.createEquipmentReservation;
    },

    async update(id, expectedVersion, input) {
      // An unchanged range is sent as it was, which the API accepts even once it has
      // passed. Who it's for is only sent when given: the API reads nobody as "for you",
      // so sending it on every edit would take over other people's reservations.
      const { reservedForParties, ...rest } = input;
      const keep = reservedForParties === undefined;
      const forVar = keep ? '' : ', $reservedForParties: [PartyInput!]';
      const forArg = keep ? '' : ', reservedForParties: $reservedForParties';
      const data = await request<{ updateEquipmentReservation: Reservation }>(
        `mutation TallyUpdateReservation(
          $id: ID!, $expectedVersion: Int!, $equipmentIds: [ID!]!, $startTime: Int!, $endTime: Int!,
          $description: String!${forVar}
        ) {
          updateEquipmentReservation(
            id: $id, expectedVersion: $expectedVersion, equipmentIds: $equipmentIds, startTime: $startTime,
            endTime: $endTime, description: $description${forArg}
          ) { ${RESERVATION} }
        }`,
        {
          id,
          expectedVersion,
          ...rest,
          ...(keep ? {} : { reservedForParties: reservedForParties.map(partyInput) }),
        },
      );
      return data.updateEquipmentReservation;
    },

    async remove(id) {
      await request('mutation TallyDeleteReservation($id: ID!) { deleteEquipmentReservation(id: $id) }', { id });
    },
  };
}
