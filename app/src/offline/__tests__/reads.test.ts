import type { SQLiteDatabase } from 'expo-sqlite';

import { GraphQLRequestError } from '@/api/graphql';
import { offlineChecklists } from '@/checklists/offline';
import type { ChecklistsApi } from '@/checklists/types';
import { migrate } from '@/contacts/db';
import { offlineDocuments } from '@/documents/offline';
import type { DocumentsApi } from '@/documents/types';
import { offlineEquipment } from '@/equipment/offline';
import type { EquipmentApi } from '@/equipment/types';
import { offlineMap } from '@/map/offline';
import type { MapApi } from '@/map/types';
import { offlineOnCall } from '@/oncall/offline';
import type { OnCallApi } from '@/oncall/types';
import { asset } from '@/photos/testing/fixtures';
import { testDatabase } from '@/testing/sqlite';

import { markStored, photoKey } from '../files';
import { Connection, createOfflineReads, OfflineError, type OfflineReads } from '../reads';
import { readRecord, sqliteStore, type OfflineStore } from '../store';
import type { StoredRecord, SyncType } from '../types';

const noNetwork = () => Promise.reject(new TypeError('Network request failed'));

// An API whose every call fails as it does without a connection.
function unreachable<T extends object>(calls: Partial<T> = {}): T {
  return new Proxy(calls, { get: (target, key) => target[key as keyof T] ?? noNetwork }) as T;
}

describe('reading and writing through the offline copy', () => {
  let db: SQLiteDatabase;
  let store: OfflineStore;
  let connection: Connection;
  let reads: OfflineReads;
  let answers: string[];

  beforeEach(async () => {
    db = testDatabase();
    await migrate(db);
    store = sqliteStore(db);
    connection = new Connection();
    answers = [];
    reads = createOfflineReads({
      db,
      store,
      connection,
      onAnswer: (from) => answers.push(from),
      onChange: () => {},
      fileUri: (name) => `file:///offline/${name}`,
      slowMs: 20,
    });
  });

  async function stored(records: [SyncType, { id: string }][], lastSyncedAt: number | null = 1) {
    await store.writePage({
      scope: 'L1',
      upserts: records.map(([type, data]): StoredRecord => ({ type, id: data.id, data })),
      removed: [],
      generation: 1,
      state: { scope: 'L1', name: 'Kiama', types: '', cursor: 'c', generation: 1, snapshotting: false, lastSyncedAt },
    });
  }
  const item = (id: string, name: string, extra: object = {}) => ({
    id,
    name,
    locationId: 'L1',
    documentIds: [],
    documents: [],
    ...extra,
  });

  it('prefers the server, and falls back when it can’t be reached', async () => {
    await stored([['EQUIPMENT', item('e1', 'Old')]]);
    const online = offlineEquipment(
      unreachable<EquipmentApi>({ list: async () => [item('e1', 'New')] as never }),
      reads,
    );
    expect((await online.list('L1'))[0].name).toBe('New');
    const offline = offlineEquipment(unreachable<EquipmentApi>(), reads);
    expect((await offline.list('L1'))[0].name).toBe('Old');
    expect(answers).toEqual(['server', 'stored']);
    expect(connection.takeFellBack()).toBe(true);
    expect(connection.takeFellBack()).toBe(false);
  });

  it('doesn’t ask the server when offline', async () => {
    await stored([['EQUIPMENT', item('e1', 'Saw')]]);
    connection.setOnline(false);
    const list = jest.fn();
    const api = offlineEquipment(unreachable<EquipmentApi>({ list, update: list }), reads);
    expect(await api.list('L1')).toHaveLength(1);
    await expect(api.update('e1', 1, {} as never)).rejects.toThrow(OfflineError);
    await expect(api.get('missing')).rejects.toThrow('isn’t saved on your phone');
    expect(list).not.toHaveBeenCalled();
  });

  it('shows what’s stored when the server is slow, or waits if nothing is', async () => {
    await stored([['EQUIPMENT', item('e1', 'Stored')]]);
    const slow = () => new Promise((resolve) => setTimeout(() => resolve([item('e1', 'Server')]), 60));
    const api = offlineEquipment(unreachable<EquipmentApi>({ list: slow as never }), reads);
    expect((await api.list('L1'))[0].name).toBe('Stored');
    expect((await api.list('L2'))[0].name).toBe('Server');
  });

  it('shows the server’s own errors, but not a 503', async () => {
    await stored([['EQUIPMENT', item('e1', 'Saw')]]);
    const failing = (e: Error) => offlineEquipment(unreachable<EquipmentApi>({ list: () => Promise.reject(e) }), reads);
    await expect(failing(new GraphQLRequestError('No', 'FORBIDDEN')).list('L1')).rejects.toThrow('No');
    expect(await failing(new GraphQLRequestError('Busy', undefined, 503)).list('L1')).toHaveLength(1);
  });

  it('doesn’t show part of a unit that hasn’t finished its first sync', async () => {
    await stored([['EQUIPMENT', item('e1', 'Saw')]], null);
    await expect(offlineEquipment(unreachable<EquipmentApi>(), reads).list('L1')).rejects.toThrow(
      'Network request failed',
    );
  });

  it('stores what a save returns, and drops what’s deleted', async () => {
    await stored([['EQUIPMENT', item('e1', 'Saw')]]);
    const api = offlineEquipment(
      unreachable<EquipmentApi>({
        update: async () => item('e1', 'Chainsaw') as never,
        create: async () => ({ ...item('e2', 'Theirs'), locationId: 'L9' }) as never,
        remove: async () => {},
      }),
      reads,
    );
    await api.update('e1', 1, {} as never);
    expect(await readRecord(db, 'EQUIPMENT', 'e1')).toMatchObject({ name: 'Chainsaw' });
    // Not one of the user's units, so never synced: not kept.
    await api.create('L9', {} as never, 'IN_SERVICE', '');
    expect(await readRecord(db, 'EQUIPMENT', 'e2')).toBeNull();
    await api.remove('e1');
    expect(await readRecord(db, 'EQUIPMENT', 'e1')).toBeNull();
  });

  it('knows what’s stowed on a vehicle, and where equipment is stowed', async () => {
    const on = (
      id: string,
      name: string,
      vehicleId: string,
      equipmentId: string | null = null,
    ): [SyncType, { id: string }] => [
      'STOWED_ITEM',
      { id, name, vehicleId, equipmentId, locationId: 'L1', places: [] } as { id: string },
    ];
    await stored([
      ['EQUIPMENT', item('truck', 'KMA48')],
      on('s1', 'Saw', 'truck'),
      on('s2', 'Axe', 'truck', 'e1'),
      on('s3', 'Bar', 'other'),
      on('s4', 'Rope', 'deleted', 'e2'),
    ]);
    const api = offlineEquipment(unreachable<EquipmentApi>(), reads);
    const at = (id: string) => ({ id, locationId: 'L1' });
    expect((await api.stowedOn(at('truck'))).map((i) => i.name)).toEqual(['Axe', 'Saw']);
    expect(await api.stowedIn(at('e1'))).toMatchObject({ item: { id: 's2' }, vehicle: { name: 'KMA48' } });
    expect(await api.stowedIn(at('e2'))).toBeNull();
    expect(await api.stowedIn(at('truck'))).toBeNull();
  });

  it('lists equipment by name, with linked documents’ current titles and no log', async () => {
    const linked = { documentIds: ['d1', 'gone'], documents: [{ id: 'd1', title: 'Old', kind: 'PDF' }] };
    await stored([
      ['EQUIPMENT', item('e1', 'trailer', linked)],
      ['EQUIPMENT', item('e2', 'Boat')],
      ['DOCUMENT', { id: 'd1', title: 'Manual', kind: 'PDF', folder: null, locationId: 'L1' } as never],
    ]);
    const api = offlineEquipment(unreachable<EquipmentApi>(), reads);
    const list = await api.list('L1');
    expect(list.map((e) => e.name)).toEqual(['Boat', 'trailer']);
    expect(list[1].documents).toEqual([{ id: 'd1', title: 'Manual', kind: 'PDF' }]);
    expect((await api.get('e1'))?.log).toEqual([]);
  });

  it('shows pins by layer, following a renamed or deleted layer', async () => {
    const pin = (id: string, title: string, layer: string | null) => ({
      ...item(id, ''),
      title,
      layer: layer ? { id: layer, name: 'Old' } : null,
    });
    await stored([
      ['MAP_LAYER', item('y1', 'Flood')],
      ['MAP_PIN', pin('p1', 'Shed', 'y1')],
      ['MAP_PIN', pin('p2', 'Gate', 'deleted')],
    ]);
    const api = offlineMap(unreachable<MapApi>(), reads);
    expect((await api.mapPins('L1', null)).map((p) => [p.title, p.layer?.name])).toEqual([
      ['Gate', undefined],
      ['Shed', 'Flood'],
    ]);
    expect((await api.mapPins('L1', 'y1')).map((p) => p.id)).toEqual(['p1']);
    expect((await api.mapPin('p1'))?.layer?.name).toBe('Flood');
  });

  it('names an on-call role’s people as they are now', async () => {
    await stored([
      [
        'MEMBER',
        { id: 'L1#u1', personId: 'u1', locationId: 'L1', name: 'Sam New', firstName: 'Sam', lastName: 'New' } as never,
      ],
      [
        'ON_CALL_ROLE',
        item('r1', 'Duty', {
          primary: { kind: 'MEMBER', id: 'u1', name: 'Sam Old' },
          secondaries: [{ kind: 'TEXT', id: null, name: 'Council' }],
        }),
      ],
    ]);
    const [role] = await offlineOnCall(unreachable<OnCallApi>(), reads).roles('L1');
    expect(role.primary?.name).toBe('Sam New');
    expect(role.secondaries[0].name).toBe('Council');
  });

  it('reads notes newest first by folder, and needs a connection for a PDF', async () => {
    const note = (id: string, updatedAt: number, folder: string | null) =>
      item(id, '', { title: id, content: '# Hi', updatedAt, folder: folder && { id: folder, name: 'Old' } });
    await stored([
      ['DOCUMENT_FOLDER', item('f1', 'Plans')],
      ['DOCUMENT', note('a', 1, 'f1')],
      ['DOCUMENT', note('b', 2, null)],
    ]);
    connection.setOnline(false);
    const api = offlineDocuments(unreachable<DocumentsApi>(), reads);
    expect((await api.documents('L1', null)).map((d) => d.id)).toEqual(['b', 'a']);
    expect((await api.documents('L1', 'f1')).map((d) => d.folder?.name)).toEqual(['Plans']);
    expect((await api.document('a'))?.content).toBe('# Hi');
    await expect(api.download('a')).rejects.toThrow('needs a connection');
  });

  it('reads checklists, but not their runs', async () => {
    await stored([['CHECKLIST', item('c1', 'Pre-start', { items: ['Oil'] })]]);
    connection.setOnline(false);
    const api = offlineChecklists(unreachable<ChecklistsApi>(), reads);
    expect((await api.checklists('L1'))[0].items).toEqual(['Oil']);
    await expect(api.runs('L1', 'FINISHED')).rejects.toThrow(OfflineError);
  });

  it('shows the photos that are on the phone, in place of the server’s', async () => {
    const photo = (id: string) => asset({ id });
    await stored([
      ['EQUIPMENT', item('e1', 'Pump', { photos: [photo('a1'), photo('a2')] })],
      ['MAP_PIN', item('p1', 'Shed', { title: 'Shed', photos: [photo('a1')] })],
    ]);
    const file = { key: photoKey('a1'), kind: 'photo' as const, type: 'EQUIPMENT' as const, recordId: 'e1' };
    await markStored(db, file, 'a1.webp', 10);
    connection.setOnline(false);

    const local = { thumbUrl: 'file:///offline/a1.webp', displayUrl: 'file:///offline/a1.webp', fullUrl: null };
    const [pump] = await offlineEquipment(unreachable<EquipmentApi>(), reads).list('L1');
    expect(pump.photos).toEqual([{ ...photo('a1'), ...local }, photo('a2')]);
    const pin = await offlineMap(unreachable<MapApi>(), reads).mapPin('p1');
    expect(pin?.photos).toEqual([{ ...photo('a1'), ...local }]);
  });

  it('finds a downloaded PDF by its version', async () => {
    await stored([['DOCUMENT', { id: 'd1', version: 2, file: { fileName: 'a.pdf', byteSize: 5 } } as { id: string }]]);
    const file = { key: 'pdf:d1:2', kind: 'pdf' as const, type: 'DOCUMENT' as const, recordId: 'd1' };
    await markStored(db, file, 'd1-2.pdf', 5);
    expect(await reads.pdf({ id: 'd1', version: 2 })).toBe('file:///offline/d1-2.pdf');
    expect(await reads.pdf({ id: 'd1', version: 3 })).toBeUndefined();
  });
});
