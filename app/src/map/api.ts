import type { GraphQLRequest } from '@/api/graphql';
import { ASSET_FIELDS } from '@/uploads/api';

import type { MapApi, MapLayer, MapPin, MapPinInput } from './types';

export const PIN_FIELDS = `
  id type title latitude longitude address note locationId version
  layer { id name }
  createdBy updatedBy createdAt updatedAt
  photos { ${ASSET_FIELDS} } photoAssetIds
  notes { id title } noteIds documents { id title kind } documentIds
`;

export const LAYER_FIELDS = 'id name locationId';

const PIN_INPUT_ARGS =
  '$type: MapPinType, $title: String!, $latitude: Float!, $longitude: Float!, $address: String, $note: String, $layerId: ID, $photoAssetIds: [ID!], $noteIds: [ID!], $documentIds: [ID!]';
const PIN_INPUT_VALUES =
  'type: $type, title: $title, latitude: $latitude, longitude: $longitude, address: $address, note: $note, layerId: $layerId, photoAssetIds: $photoAssetIds, noteIds: $noteIds, documentIds: $documentIds';

// The Map API (`Location.mapPins`, `createMapPin`, …).
export function createMapApi(request: GraphQLRequest): MapApi {
  return {
    async mapLayers(locationId) {
      const data = await request<{ tallyLocation: { mapLayers: MapLayer[] } }>(
        `query TallyMapLayers($locationId: ID!) { tallyLocation(id: $locationId) { mapLayers { ${LAYER_FIELDS} } } }`,
        { locationId },
      );
      return data.tallyLocation.mapLayers;
    },

    async mapPins(locationId, layerId) {
      const data = await request<{ tallyLocation: { mapPins: MapPin[] } }>(
        `query TallyMapPins($locationId: ID!, $layerId: ID) {
          tallyLocation(id: $locationId) { mapPins(layerId: $layerId) { ${PIN_FIELDS} } }
        }`,
        { locationId, layerId },
      );
      return data.tallyLocation.mapPins;
    },

    async mapPin(id) {
      const data = await request<{ mapPin: MapPin | null }>(
        `query TallyMapPin($id: ID!) { mapPin(id: $id) { ${PIN_FIELDS} } }`,
        { id },
      );
      return data.mapPin;
    },

    async createMapPin(locationId, input: MapPinInput) {
      const data = await request<{ createMapPin: MapPin }>(
        `mutation TallyCreateMapPin($locationId: ID!, ${PIN_INPUT_ARGS}) {
          createMapPin(locationId: $locationId, ${PIN_INPUT_VALUES}) { ${PIN_FIELDS} }
        }`,
        { locationId, ...input },
      );
      return data.createMapPin;
    },

    async updateMapPin(id, expectedVersion, input: MapPinInput) {
      const data = await request<{ updateMapPin: MapPin }>(
        `mutation TallyUpdateMapPin($id: ID!, $expectedVersion: Int!, ${PIN_INPUT_ARGS}) {
          updateMapPin(id: $id, expectedVersion: $expectedVersion, ${PIN_INPUT_VALUES}) { ${PIN_FIELDS} }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateMapPin;
    },

    async deleteMapPin(id) {
      await request('mutation TallyDeleteMapPin($id: ID!) { deleteMapPin(id: $id) }', { id });
    },

    async createMapLayer(locationId, name) {
      const data = await request<{ createMapLayer: MapLayer }>(
        `mutation TallyCreateMapLayer($locationId: ID!, $name: String!) {
          createMapLayer(locationId: $locationId, name: $name) { ${LAYER_FIELDS} }
        }`,
        { locationId, name },
      );
      return data.createMapLayer;
    },

    async renameMapLayer(id, name) {
      const data = await request<{ renameMapLayer: MapLayer }>(
        `mutation TallyRenameMapLayer($id: ID!, $name: String!) { renameMapLayer(id: $id, name: $name) { ${LAYER_FIELDS} } }`,
        { id, name },
      );
      return data.renameMapLayer;
    },

    async deleteMapLayer(id) {
      await request('mutation TallyDeleteMapLayer($id: ID!) { deleteMapLayer(id: $id) }', { id });
    },
  };
}
