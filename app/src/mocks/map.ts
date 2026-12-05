import { GraphQLRequestError } from '@/api/graphql';
import type { MapApi, MapLayer, MapPin, MapPinInput } from '@/map/types';

import { checkPhotoAssetIds, mockAttachedPhotos } from './attachments';
import { checkDocumentIds, mockLinkedDocuments } from './linkeddocuments';
import { checkNoteIds, mockLinkedNotes } from './linkednotes';
import { mockNoteIdByTitle } from './notes';

// An in-memory stand-in for the Map API, used with EXPO_PUBLIC_MOCK_AUTH=1. It
// follows the same rules as the server, so the
// screens can be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

let nextId = 1;
const id = () => `mock-pin-${nextId++}`;

const layers: MapLayer[] = [
  { id: 'hazards', name: 'Hazards', locationId: 'kiama' },
  { id: 'resources', name: 'Resources', locationId: 'kiama' },
];

type Row = Omit<MapPin, 'layer' | 'photos' | 'notes' | 'documents'> & { layerId: string | null };
const rows: Row[] = [];

const now = () => Math.floor(Date.now() / 1000);

function present(r: Row): MapPin {
  const layer = layers.find((l) => l.id === r.layerId);
  const { layerId: _layerId, ...rest } = r;
  return {
    ...rest,
    layer: layer ? { id: layer.id, name: layer.name } : null,
    photos: mockAttachedPhotos(r.photoAssetIds),
    notes: mockLinkedNotes(r.noteIds),
    documents: mockLinkedDocuments(r.documentIds),
  };
}

function seed(locationId: string, input: MapPinInput, hoursAgo: number) {
  const at = now() - hoursAgo * 3600;
  rows.push({
    id: id(),
    locationId,
    ...input,
    photoAssetIds: [],
    noteIds: input.noteIds ?? [],
    documentIds: input.documentIds ?? [],
    version: 1,
    createdBy: 'sam.lee@example.com',
    updatedBy: 'sam.lee@example.com',
    createdAt: at,
    updatedAt: at,
  });
}

seed(
  'kiama',
  {
    type: null,
    title: 'Staging area',
    latitude: -34.6735,
    longitude: 150.847,
    address: 'Car park behind the unit shed',
    note: 'Room for four vehicles. The gate code is in Notes.',
    layerId: 'resources',
    noteIds: [mockNoteIdByTitle('Shed alarm code')],
  },
  3,
);
seed(
  'kiama',
  {
    type: null,
    title: 'Sandbag pick-up',
    latitude: -34.679,
    longitude: 150.844,
    address: '',
    note: 'Self-serve sand and bags during storms.',
    layerId: 'resources',
  },
  50,
);
seed(
  'kiama',
  {
    type: 'FLOOD',
    title: 'Causeway floods',
    latitude: -34.661,
    longitude: 150.838,
    address: 'Low-level crossing on the creek road',
    note: 'Goes under after heavy rain. Close it and use the bridge to the north.',
    layerId: 'hazards',
  },
  120,
);
seed(
  'kiama',
  {
    type: null,
    title: 'Helicopter landing spot',
    latitude: -34.6718,
    longitude: 150.8518,
    address: '',
    note: '',
    layerId: null,
  },
  300,
);
seed(
  'kiama',
  {
    type: 'ACCESS',
    title: 'Fire trail gate',
    latitude: -34.656,
    longitude: 150.829,
    address: 'End of the ridge road',
    note: 'Padlocked. The code is in Notes.',
    layerId: null,
  },
  200,
);
seed(
  'kiama',
  {
    type: 'HAZARD',
    title: 'Unstable embankment',
    latitude: -34.685,
    longitude: 150.838,
    address: '',
    note: 'Slipped in the last storm. Keep vehicles back from the edge.',
    layerId: 'hazards',
  },
  80,
);
seed(
  'ku-ring-gai',
  {
    type: 'ENTRY',
    title: 'Unit HQ',
    latitude: -33.7302,
    longitude: 151.1514,
    address: '',
    note: 'Use the side gate on the lane.',
    layerId: null,
  },
  10,
);

const delay = () => new Promise((r) => setTimeout(r, 150));

function find(pinId: string): Row {
  const row = rows.find((r) => r.id === pinId);
  if (!row) throw new GraphQLRequestError(`Map pin with ID ${pinId} missing`, 'NOT_FOUND');
  return row;
}

function check(input: MapPinInput): MapPinInput {
  const title = input.title.trim();
  if (!title) throw new GraphQLRequestError('A pin needs a title', 'BAD_REQUEST');
  if (!(Math.abs(input.latitude) <= 90) || !(Math.abs(input.longitude) <= 180)) {
    throw new GraphQLRequestError('A pin’s position must be on the map', 'BAD_REQUEST');
  }
  return { ...input, title, address: input.address.trim(), note: input.note.trim() ? input.note : '' };
}

export const mockMapApi: MapApi = {
  async mapLayers(locationId) {
    await delay();
    return layers.filter((l) => l.locationId === locationId).sort((a, b) => a.name.localeCompare(b.name));
  },
  async mapPins(locationId, layerId) {
    await delay();
    return rows
      .filter((r) => r.locationId === locationId && (!layerId || r.layerId === layerId))
      .sort((a, b) => a.title.localeCompare(b.title))
      .map(present);
  },
  async mapPin(pinId) {
    await delay();
    const row = rows.find((r) => r.id === pinId);
    return row ? present(row) : null;
  },
  async createMapPin(locationId, input) {
    await delay();
    const at = now();
    const row: Row = {
      id: id(),
      locationId,
      ...check(input),
      photoAssetIds: checkPhotoAssetIds(input.photoAssetIds, []) ?? [],
      noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
      documentIds: checkDocumentIds(input.documentIds, [], locationId, input.noteIds?.length ?? 0) ?? [],
      version: 1,
      createdBy: ME,
      updatedBy: null,
      createdAt: at,
      updatedAt: at,
    };
    rows.push(row);
    return present(row);
  },
  async updateMapPin(pinId, expectedVersion, input) {
    await delay();
    const row = find(pinId);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This pin was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    Object.assign(row, {
      ...check(input),
      photoAssetIds: checkPhotoAssetIds(input.photoAssetIds, row.photoAssetIds) ?? row.photoAssetIds,
      noteIds: checkNoteIds(input.noteIds, row.noteIds, row.locationId) ?? row.noteIds,
      documentIds:
        checkDocumentIds(input.documentIds, row.documentIds, row.locationId, (input.noteIds ?? row.noteIds).length) ??
        row.documentIds,
      version: row.version + 1,
      updatedBy: ME,
      updatedAt: now(),
    });
    return present(row);
  },
  async deleteMapPin(pinId) {
    await delay();
    rows.splice(rows.indexOf(find(pinId)), 1);
  },
  async createMapLayer(locationId, name) {
    await delay();
    const layer = { id: id(), name: name.trim(), locationId };
    layers.push(layer);
    return layer;
  },
  async renameMapLayer(layerId, name) {
    await delay();
    const layer = layers.find((l) => l.id === layerId);
    if (!layer) throw new GraphQLRequestError(`Map layer with ID ${layerId} missing`, 'NOT_FOUND');
    layer.name = name.trim();
    return layer;
  },
  async deleteMapLayer(layerId) {
    await delay();
    const i = layers.findIndex((l) => l.id === layerId);
    if (i >= 0) layers.splice(i, 1);
  },
};
