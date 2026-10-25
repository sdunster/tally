import type { GraphQLRequest } from '@/api/graphql';

import type { MapApi, MapLayer, MapLocation, MapPin, MapPinInput } from './types';

const PIN = `
  id type title latitude longitude address note locationId version
  layer { id name }
  createdBy updatedBy createdAt updatedAt
`;

const LAYER = 'id name locationId';

const PIN_INPUT_ARGS =
  '$type: MapPinType, $title: String!, $latitude: Float!, $longitude: Float!, $address: String, $note: String, $layerId: ID';
const PIN_INPUT_VALUES =
  'type: $type, title: $title, latitude: $latitude, longitude: $longitude, address: $address, note: $note, layerId: $layerId';

// SESLogin's Map API (`Location.mapPins`, `createMapPin`, …). See its api/README.md "Map".
export function createMapApi(request: GraphQLRequest): MapApi {
  return {
    async locations() {
      const data = await request<{ tallyViewer: { locations: MapLocation[] } }>(
        'query TallyLocations { tallyViewer { locations { id name } } }',
      );
      return [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name));
    },

    async mapLayers(locationId) {
      const data = await request<{ tallyLocation: { mapLayers: MapLayer[] } }>(
        `query TallyMapLayers($locationId: ID!) { tallyLocation(id: $locationId) { mapLayers { ${LAYER} } } }`,
        { locationId },
      );
      return data.tallyLocation.mapLayers;
    },

    async mapPins(locationId, layerId) {
      const data = await request<{ tallyLocation: { mapPins: MapPin[] } }>(
        `query TallyMapPins($locationId: ID!, $layerId: ID) {
          tallyLocation(id: $locationId) { mapPins(layerId: $layerId) { ${PIN} } }
        }`,
        { locationId, layerId },
      );
      return data.tallyLocation.mapPins;
    },

    async mapPin(id) {
      const data = await request<{ mapPin: MapPin | null }>(
        `query TallyMapPin($id: ID!) { mapPin(id: $id) { ${PIN} } }`,
        { id },
      );
      return data.mapPin;
    },

    async createMapPin(locationId, input: MapPinInput) {
      const data = await request<{ createMapPin: MapPin }>(
        `mutation TallyCreateMapPin($locationId: ID!, ${PIN_INPUT_ARGS}) {
          createMapPin(locationId: $locationId, ${PIN_INPUT_VALUES}) { ${PIN} }
        }`,
        { locationId, ...input },
      );
      return data.createMapPin;
    },

    async updateMapPin(id, expectedVersion, input: MapPinInput) {
      const data = await request<{ updateMapPin: MapPin }>(
        `mutation TallyUpdateMapPin($id: ID!, $expectedVersion: Int!, ${PIN_INPUT_ARGS}) {
          updateMapPin(id: $id, expectedVersion: $expectedVersion, ${PIN_INPUT_VALUES}) { ${PIN} }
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
          createMapLayer(locationId: $locationId, name: $name) { ${LAYER} }
        }`,
        { locationId, name },
      );
      return data.createMapLayer;
    },

    async renameMapLayer(id, name) {
      const data = await request<{ renameMapLayer: MapLayer }>(
        `mutation TallyRenameMapLayer($id: ID!, $name: String!) { renameMapLayer(id: $id, name: $name) { ${LAYER} } }`,
        { id, name },
      );
      return data.renameMapLayer;
    },

    async deleteMapLayer(id) {
      await request('mutation TallyDeleteMapLayer($id: ID!) { deleteMapLayer(id: $id) }', { id });
    },
  };
}
