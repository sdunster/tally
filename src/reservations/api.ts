import type { GraphQLRequest } from '@/api/graphql';

import type {
  ReservableEquipment,
  Reservation,
  ReservationConflict,
  ReservationLocation,
  ReservationsApi,
} from './types';

const EQUIPMENT = 'id type name status';

const RESERVATION = `
  id locationId startTime endTime equipmentIds equipment { ${EQUIPMENT} }
  reservedFor reservedForText reservedForViewer description version
  createdBy updatedBy createdAt updatedAt
`;

const CONFLICT = 'id startTime endTime reservedFor equipment { id name }';

// SESLogin's equipment reservations API (`Location.equipmentReservations`,
// `createEquipmentReservation`, …). See its api/README.md "Equipment reservations".
export function createReservationsApi(request: GraphQLRequest): ReservationsApi {
  return {
    async locations() {
      const data = await request<{ tallyViewer: { locations: ReservationLocation[] } }>(
        'query TallyLocations { tallyViewer { locations { id name } } }',
      );
      return [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name));
    },

    async list(locationId) {
      const data = await request<{ tallyLocation: { equipmentReservations: Reservation[] } }>(
        `query TallyReservations($locationId: ID!) {
          tallyLocation(id: $locationId) { equipmentReservations { ${RESERVATION} } }
        }`,
        { locationId },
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
          $reservedFor: String, $description: String
        ) {
          createEquipmentReservation(
            locationId: $locationId, equipmentIds: $equipmentIds, startTime: $startTime, endTime: $endTime,
            reservedFor: $reservedFor, description: $description
          ) { ${RESERVATION} }
        }`,
        { locationId, ...input, reservedFor: input.reservedFor ?? '' },
      );
      return data.createEquipmentReservation;
    },

    async update(id, expectedVersion, input) {
      // An unchanged range is sent as it was, which SESLogin accepts even once it has
      // passed. `reservedFor` is only sent when given: SESLogin reads a blank one as "for
      // you", so sending it on every edit would take over other people's reservations.
      const { reservedFor, ...rest } = input;
      const forVar = reservedFor === undefined ? '' : ', $reservedFor: String';
      const forArg = reservedFor === undefined ? '' : ', reservedFor: $reservedFor';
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
        { id, expectedVersion, ...rest, ...(reservedFor === undefined ? {} : { reservedFor }) },
      );
      return data.updateEquipmentReservation;
    },

    async remove(id) {
      await request('mutation TallyDeleteReservation($id: ID!) { deleteEquipmentReservation(id: $id) }', { id });
    },
  };
}
