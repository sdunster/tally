import type { GraphQLRequest } from '@/api/graphql';
import { ASSET_FIELDS } from '@/uploads/api';

import type { Equipment, EquipmentApi, EquipmentWithLog } from './types';

export const EQUIPMENT_FIELDS = `
  id type name description status statusChangedAt lastCheckedAt locationId version
  createdBy updatedBy createdAt updatedAt
  photos { ${ASSET_FIELDS} } photoAssetIds
  notes { id title } noteIds documents { id title kind } documentIds
`;

const WITH_LOG = `${EQUIPMENT_FIELDS} log { id kind previousStatus status comment createdAt createdBy }`;

// The Equipment API (`Location.equipment`, `changeEquipmentStatus`, …).
export function createEquipmentApi(request: GraphQLRequest): EquipmentApi {
  return {
    async list(locationId) {
      const data = await request<{ tallyLocation: { equipment: Equipment[] } }>(
        `query TallyEquipmentList($locationId: ID!) { tallyLocation(id: $locationId) { equipment { ${EQUIPMENT_FIELDS} } } }`,
        { locationId },
      );
      return data.tallyLocation.equipment;
    },

    async get(id) {
      const data = await request<{ equipment: EquipmentWithLog | null }>(
        `query TallyEquipment($id: ID!) { equipment(id: $id) { ${WITH_LOG} } }`,
        { id },
      );
      return data.equipment;
    },

    async create(locationId, input, status, comment) {
      const data = await request<{ createEquipment: Equipment }>(
        `mutation TallyCreateEquipment(
          $locationId: ID!, $type: EquipmentType!, $name: String!, $description: String,
          $status: EquipmentStatus!, $comment: String, $photoAssetIds: [ID!], $noteIds: [ID!], $documentIds: [ID!]
        ) {
          createEquipment(
            locationId: $locationId, type: $type, name: $name, description: $description,
            status: $status, comment: $comment, photoAssetIds: $photoAssetIds, noteIds: $noteIds, documentIds: $documentIds
          ) { ${EQUIPMENT_FIELDS} }
        }`,
        { locationId, ...input, status, comment },
      );
      return data.createEquipment;
    },

    async update(id, expectedVersion, input) {
      const data = await request<{ updateEquipment: Equipment }>(
        `mutation TallyUpdateEquipment(
          $id: ID!, $expectedVersion: Int!, $type: EquipmentType!, $name: String!, $description: String!,
          $photoAssetIds: [ID!], $noteIds: [ID!], $documentIds: [ID!]
        ) {
          updateEquipment(
            id: $id, expectedVersion: $expectedVersion, type: $type, name: $name, description: $description,
            photoAssetIds: $photoAssetIds, noteIds: $noteIds, documentIds: $documentIds
          ) { ${EQUIPMENT_FIELDS} }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateEquipment;
    },

    async remove(id) {
      await request('mutation TallyDeleteEquipment($id: ID!) { deleteEquipment(id: $id) }', { id });
    },

    async changeStatus(id, status, comment) {
      const data = await request<{ changeEquipmentStatus: EquipmentWithLog }>(
        `mutation TallyChangeEquipmentStatus($id: ID!, $status: EquipmentStatus!, $comment: String!) {
          changeEquipmentStatus(id: $id, status: $status, comment: $comment) { ${WITH_LOG} }
        }`,
        { id, status, comment },
      );
      return data.changeEquipmentStatus;
    },

    async check(id, comment) {
      const data = await request<{ checkEquipment: EquipmentWithLog }>(
        `mutation TallyCheckEquipment($id: ID!, $comment: String) {
          checkEquipment(id: $id, comment: $comment) { ${WITH_LOG} }
        }`,
        { id, comment },
      );
      return data.checkEquipment;
    },
  };
}
