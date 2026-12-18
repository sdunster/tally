import { GraphQLRequestError } from '@/api/graphql';
import type {
  Equipment,
  EquipmentApi,
  EquipmentLogEntry,
  EquipmentStatus,
  EquipmentType,
  EquipmentWithLog,
} from '@/equipment/types';

import type { StowedItem, StowedPlace } from '@/stowage/types';

import { checkPhotoAssetIds, mockAttachedPhotos } from './attachments';
import { checkDocumentIds, mockLinkedDocuments } from './linkeddocuments';
import { checkNoteIds, mockLinkedNotes } from './linkednotes';
import { mockNoteIdByTitle } from './notes';

// An in-memory stand-in for the Equipment API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server,
// so the screens can be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

let nextId = 1;
const id = () => `mock-equipment-${nextId++}`;

type Row = Omit<Equipment, 'photos' | 'notes' | 'documents'> & { log: EquipmentLogEntry[] };
const rows: Row[] = [];

const now = () => Math.floor(Date.now() / 1000);

function entry(
  kind: EquipmentLogEntry['kind'],
  previousStatus: EquipmentStatus | null,
  status: EquipmentStatus,
  comment: string,
  createdAt: number,
  createdBy: string,
): EquipmentLogEntry {
  return { id: id(), kind, previousStatus, status, comment, createdAt, createdBy };
}

function seed(
  locationId: string,
  type: EquipmentType,
  name: string,
  description: string,
  history: { kind: EquipmentLogEntry['kind']; status: EquipmentStatus; comment: string; daysAgo: number }[],
  noteIds: string[] = [],
) {
  const at = (days: number) => now() - Math.round(days * 86400);
  const log: EquipmentLogEntry[] = [];
  let status: EquipmentStatus | null = null;
  let statusChangedAt = 0;
  let lastCheckedAt: number | null = null;
  for (const h of history) {
    const when = at(h.daysAgo);
    if (h.kind === 'CHECK') {
      log.unshift(entry('CHECK', null, status ?? h.status, h.comment, when, 'sam.lee@example.com'));
      lastCheckedAt = when;
    } else {
      log.unshift(entry('STATUS_CHANGE', status, h.status, h.comment, when, 'sam.lee@example.com'));
      status = h.status;
      statusChangedAt = when;
    }
  }
  const createdAt = at(history[0].daysAgo);
  rows.push({
    id: id(),
    locationId,
    type,
    name,
    description,
    status: status ?? 'IN_SERVICE',
    statusChangedAt,
    lastCheckedAt,
    photoAssetIds: [],
    noteIds,
    documentIds: [],
    version: 1,
    createdBy: 'sam.lee@example.com',
    updatedBy: null,
    createdAt,
    updatedAt: createdAt,
    log,
  });
}

seed(
  'kiama',
  'VEHICLE',
  'KMA48',
  'Isuzu NPS 4WD storm truck. Keys in the key safe.',
  [
    { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 400 },
    { kind: 'STATUS_CHANGE', status: 'OUT_OF_SERVICE', comment: 'Flat rear tyre', daysAgo: 12 },
    { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: 'Tyre replaced', daysAgo: 9 },
    { kind: 'CHECK', status: 'IN_SERVICE', comment: 'Fuel full, lights OK', daysAgo: 2 },
  ],
  [mockNoteIdByTitle('KMA48 pre-start checklist')],
);
seed('kiama', 'VEHICLE', 'KMA45', 'Toyota LandCruiser. Tows the flood rescue boat.', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 600 },
  { kind: 'CHECK', status: 'IN_SERVICE', comment: 'Tyres and towbar OK', daysAgo: 5 },
]);
seed('kiama', 'VEHICLE', 'SES43C', 'Command vehicle on loan from the zone.', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 45 },
  { kind: 'STATUS_CHANGE', status: 'HAS_ISSUE', comment: 'Light bar flickers', daysAgo: 6 },
]);
seed('kiama', 'TRAILER', 'Lighting trailer', 'Generator and two light towers.', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 300 },
  { kind: 'STATUS_CHANGE', status: 'BORROWED', comment: 'Lent to Ku-ring-gai for the weekend', daysAgo: 1 },
]);
seed('kiama', 'VESSEL', 'Flood rescue boat 1', '', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 500 },
  { kind: 'STATUS_CHANGE', status: 'OUT_OF_SERVICE', comment: 'Outboard due for service', daysAgo: 20 },
]);
seed('kiama', 'RADIO', 'Handheld radio 4', 'GRN handheld, charger in the comms room.', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 200 },
  { kind: 'STATUS_CHANGE', status: 'MISSING', comment: 'Not returned after the Saturday job', daysAgo: 3 },
]);
seed('kiama', 'BAG', 'First aid kit A', '', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 100 },
  { kind: 'CHECK', status: 'IN_SERVICE', comment: 'Restocked bandages', daysAgo: 30 },
]);
seed('kiama', 'TOOL', 'Chainsaw 2', 'Stihl MS 250.', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 150 },
  { kind: 'STATUS_CHANGE', status: 'HAS_ISSUE', comment: 'Chain is blunt, still cuts', daysAgo: 4 },
]);
seed('ku-ring-gai', 'BOX', 'Roof kit', 'Tarps, ropes and sandbags.', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 60 },
]);

seed('kiama', 'TOOL', 'Vortex', 'Artificial high directional. Stowed on KMA48.', [
  { kind: 'STATUS_CHANGE', status: 'IN_SERVICE', comment: '', daysAgo: 250 },
  { kind: 'CHECK', status: 'IN_SERVICE', comment: 'All pins there', daysAgo: 21 },
]);

// What's stowed on KMA48: a little of its real list.
const place = (locker: string | null, quantity: number | null = 1, shelf: string | null = null): StowedPlace => ({
  locker,
  shelf,
  quantity,
});
const STOWED: [category: string, name: string, places: StowedPlace[], notes?: string, equipment?: string][] = [
  ['HYDRAULIC KIT', 'HYDRAULIC CUTTER LUKAS S510', [place('Locker 6')]],
  [
    'HYDRAULIC KIT',
    'HYD RAM TELESCOPIC 575mm R420',
    [place('Locker 6', null)],
    'Shared qty: 2 rams in total (820mm R430 and/or 575mm R420)',
  ],
  ['POWER TOOLS', 'MILWAUKEE M18 ANGLE GRINDER SKIN', [place('Locker 2')]],
  ['POWER TOOLS', 'MILWAUKEE PACKOUT TOOL BOX SLIM', [place('Locker 2', 2), place('Locker 10', 1)]],
  ['POWER TOOLS', '7600 PELICAN LED TORCH AND WAND', [place('Cabin', 2)]],
  ['CONSUMABLES', 'DISC CUTTING STEEL 125MM ANGLE GRINDER', [place('Locker 2', 5)]],
  ['CONSUMABLES', 'SCREW, HEXAGONAL, ROOF, METAL CL3 (100)', [place('Cabin', 1, 'Packout Organiser')]],
  ['PATIENT / CASUALTY HANDLING', 'BLANKET, RESCUE, 100% COTTON', [place('Locker 2', 3), place('Locker 6', 2)]],
  ['HEIGHTS AND DEPTHS', 'VORTEX ARIZONA EDGE MANAGEMENT KIT', [place('Locker 6')], '', 'Vortex'],
  ['HEIGHTS AND DEPTHS', 'POWERMASTER F/G LADDER EXT 7.6M 160KG YL', [place('Roof')]],
  ['LIFTING AND STABILISATION', 'LACKET STABILISER BAR BUNDLE', [place(null)], 'Locker number not given in source'],
];
const stowed: StowedItem[] = STOWED.map(([category, name, places, notes = '', equipment], i) => ({
  id: `mock-stowed-${i + 1}`,
  locationId: 'kiama',
  vehicleId: mockEquipmentIdByName('KMA48'),
  name,
  category,
  notes,
  places,
  equipmentId: equipment ? mockEquipmentIdByName(equipment) : null,
  version: 1,
  createdAt: now(),
  updatedAt: now(),
}));

// For the offline copy that Search reads.
export function mockStowedItems(locationId: string): StowedItem[] {
  return stowed.filter((i) => i.locationId === locationId);
}

const delay = () => new Promise((r) => setTimeout(r, 150));

function find(equipmentId: string): Row {
  const row = rows.find((r) => r.id === equipmentId);
  if (!row) throw new GraphQLRequestError(`Equipment with ID ${equipmentId} missing`, 'NOT_FOUND');
  return row;
}

function checkName(name: string): string {
  const n = name.trim();
  if (!n) throw new GraphQLRequestError('Equipment needs a name', 'BAD_REQUEST');
  return n;
}

function present(r: Row): Equipment {
  const { log: _log, ...rest } = r;
  return {
    ...rest,
    photos: mockAttachedPhotos(r.photoAssetIds),
    notes: mockLinkedNotes(r.noteIds),
    documents: mockLinkedDocuments(r.documentIds),
  };
}

function withLog(r: Row): EquipmentWithLog {
  return { ...present(r), log: [...r.log] };
}

export const mockEquipmentApi: EquipmentApi = {
  async list(locationId) {
    await delay();
    return rows
      .filter((r) => r.locationId === locationId)
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .map(present);
  },
  async get(equipmentId) {
    await delay();
    const row = rows.find((r) => r.id === equipmentId);
    return row ? withLog(row) : null;
  },
  async create(locationId, input, status, comment) {
    await delay();
    const at = now();
    const row: Row = {
      id: id(),
      locationId,
      type: input.type,
      name: checkName(input.name),
      description: input.description.trim(),
      status,
      statusChangedAt: at,
      lastCheckedAt: null,
      photoAssetIds: checkPhotoAssetIds(input.photoAssetIds, []) ?? [],
      noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
      documentIds: checkDocumentIds(input.documentIds, [], locationId, input.noteIds?.length ?? 0) ?? [],
      version: 1,
      createdBy: ME,
      updatedBy: null,
      createdAt: at,
      updatedAt: at,
      log: [entry('STATUS_CHANGE', null, status, comment.trim(), at, ME)],
    };
    rows.push(row);
    return present(row);
  },
  async update(equipmentId, expectedVersion, input) {
    await delay();
    const row = find(equipmentId);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This equipment was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    Object.assign(row, {
      type: input.type,
      name: checkName(input.name),
      description: input.description.trim(),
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
  async remove(equipmentId) {
    await delay();
    rows.splice(rows.indexOf(find(equipmentId)), 1);
  },
  async changeStatus(equipmentId, status, comment) {
    await delay();
    const row = find(equipmentId);
    if (!comment.trim()) throw new GraphQLRequestError('Say why the status is changing', 'BAD_REQUEST');
    if (row.status === status) throw new GraphQLRequestError('The equipment already has that status', 'BAD_REQUEST');
    const at = now();
    row.log.unshift(entry('STATUS_CHANGE', row.status, status, comment.trim(), at, ME));
    row.status = status;
    row.statusChangedAt = at;
    return withLog(row);
  },
  async check(equipmentId, comment) {
    await delay();
    const row = find(equipmentId);
    const at = now();
    row.log.unshift(entry('CHECK', null, row.status, comment.trim(), at, ME));
    row.lastCheckedAt = at;
    return withLog(row);
  },
  async stowedOn(vehicle) {
    await delay();
    return stowed.filter((i) => i.vehicleId === vehicle.id).sort((a, b) => a.name.localeCompare(b.name));
  },
  async stowedIn(equipment) {
    await delay();
    const item = stowed.find((i) => i.equipmentId === equipment.id);
    const vehicle = item && rows.find((r) => r.id === item.vehicleId);
    return vehicle ? { item, vehicle: { id: vehicle.id, name: vehicle.name } } : null;
  },
};

// The ID of a seeded piece of equipment, by name: for the mock items that link to equipment
// (see ./agendas).
export function mockEquipmentIdByName(name: string): string {
  const row = rows.find((r) => r.name === name);
  if (!row) throw new Error(`No mock equipment called ${name}`);
  return row.id;
}
