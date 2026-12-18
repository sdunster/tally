import type { SQLiteDatabase } from 'expo-sqlite';

import { migrate } from '@/contacts/db';
import { sqliteStore, type OfflineStore } from '@/offline/store';
import type { StoredRecord, SyncType } from '@/offline/types';
import { testDatabase } from '@/testing/sqlite';

import { searchMembers, searchRecords } from '../db';

const record = (type: SyncType, id: string, data: object): StoredRecord => ({ type, id, data: { id, ...data } });

const RECORDS = [
  record('MEMBER', 'L1#p1', {
    personId: 'p1',
    locationId: 'L1',
    name: 'Pat O’Connor',
    firstName: 'Pat',
    lastName: 'O’Connor',
    mobile: '0412 345 678',
    role: 'MEMBER',
  }),
  record('SHARED_CONTACT', 'shared', { name: 'José’s Towing', phone: '+61 412 999 888', description: 'After hours' }),
  record('EQUIPMENT', 'pump', { name: 'Flood pump', type: 'TOOL', status: 'HAS_ISSUE', description: 'Needs a hose' }),
  record('DOCUMENT', 'manual', {
    title: 'Manual',
    content: `${'Start here. '.repeat(30)}The **pumps** are\n\nin the shed. ${'More after it. '.repeat(30)}`,
    file: { fileName: 'honda.pdf' },
  }),
  record('DOCUMENT', 'pumps', { title: 'Pumps', content: 'All about them' }),
  record('DOCUMENT_FOLDER', 'folder', { name: 'Training' }),
  record('CHECKLIST', 'checklist', { name: 'Pre-start', description: 'Weekly', items: ['Oil', 'Tyre pressure'] }),
  record('ON_CALL_ROLE', 'role', {
    name: 'Duty Officer',
    phone: '02 4200 0000',
    description: 'Nights',
    primary: { kind: 'MEMBER', id: 'p1', name: 'Pat O’Connor' },
    secondaries: [],
  }),
  record('MAP_PIN', 'pin', {
    title: 'Back gate',
    type: 'ACCESS',
    address: '1 Café Lane',
    layer: null,
    note: 'Code 50%',
  }),
  record('MAP_LAYER', 'layer', { name: 'Hydrants' }),
];

describe.each([['FTS5', true] as const, ['LIKE', false] as const])('searching with %s', (_, fts) => {
  let db: SQLiteDatabase;
  let store: OfflineStore;
  beforeEach(async () => {
    db = testDatabase();
    if (!fts) {
      // As the web build does.
      const exec = db.execAsync;
      db.execAsync = async (sql) => {
        if (sql.includes('USING fts5')) throw new Error('no such module: fts5');
        return exec(sql);
      };
    }
    await migrate(db);
    store = sqliteStore(db);
    await write('L1', RECORDS);
  });

  const write = (scope: string, upserts: StoredRecord[]) =>
    store.writePage({
      scope,
      upserts,
      removed: [],
      generation: 1,
      state: { scope, name: scope, types: '', cursor: 'c', generation: 1, snapshotting: false, lastSyncedAt: 1 },
    });
  const search = (query: string, limit = 5, hidden?: string[]) =>
    searchRecords(db, query, { limit: () => limit, hidden });
  const ids = async (query: string) =>
    (await search(query))
      .flatMap((g) => g.results)
      .map((r) => r.id)
      .sort();

  it.each([
    // Titles, keywords and text.
    ['towing', ['shared']],
    ['after hours', ['shared']],
    ['flood', ['pump']],
    ['has an issue', ['pump']],
    ['tool', ['pump']],
    ['hose', ['pump']],
    ['manual', ['manual']],
    ['honda', ['manual']],
    ['shed', ['manual']],
    ['training', ['folder']],
    ['tyre', ['checklist']],
    ['weekly', ['checklist']],
    ['duty', ['role']],
    ['nights', ['role']],
    ['gate', ['pin']],
    ['access', ['pin']],
    ['code', ['pin']],
    ['hydrants', ['layer']],
    // Every word, in any order and from any of them.
    ['hose flood', ['pump']],
    ['flood gate', []],
    // Case, accents and punctuation.
    ['HYDR', ['layer']],
    ['jose', ['shared']],
    ['josé', ['shared']],
    ['cafe', fts ? ['pin'] : []],
    ['oconnor', ['role']],
    ['o’connor', ['role']],
    ["o'connor", ['role']],
    ['pre-start', ['checklist']],
    ['prestart', ['checklist']],
    // A phone number however it's written.
    ['0412 999', ['shared']],
    ['+61 412 999 888', ['shared']],
    ['61412999888', ['shared']],
    ['(02) 4200', ['role']],
    // Nothing that's taken as part of the query language.
    ['"gate"', fts ? ['pin'] : []],
    ['gate"', fts ? ['pin'] : []],
    ['gate OR hydrants', []],
    ['title:gate', []],
    ['50%', ['pin']],
    ['-', []],
    ['"', []],
    ['***', []],
    ['', []],
  ])('finds %j', async (query, expected) => {
    expect(await ids(query)).toEqual(expected);
  });

  it('puts a match in the title first', async () => {
    const [documents] = (await search('pumps')).filter((g) => g.type === 'DOCUMENT');
    expect(documents.results.map((r) => r.id)).toEqual(['pumps', 'manual']);
  });

  it('shows the text only where it matched', async () => {
    const results = (await search('pumps')).flatMap((g) => g.results);
    expect(results.find((r) => r.id === 'pumps')?.excerpt).toBeNull();
    const excerpt = results.find((r) => r.id === 'manual')?.excerpt;
    expect(excerpt?.filter((e) => e.match)).toEqual([{ text: 'pumps', match: true }]);
    const text = excerpt?.map((e) => e.text).join('');
    expect(text).toContain('The pumps are in the shed.');
    expect(text).toMatch(/^….*…$/);
    expect(text?.length).toBeLessThan(150);
  });

  it('limits each type, and says how many there are', async () => {
    const more = ['a', 'b', 'c'].map((id) => record('MAP_LAYER', id, { name: `Hydrants ${id}` }));
    await store.writePage({
      scope: 'L2',
      upserts: more,
      removed: [],
      generation: 1,
      state: { scope: 'L2', name: 'L2', types: '', cursor: 'c', generation: 1, snapshotting: false, lastSyncedAt: 1 },
    });
    const [group] = await search('hydrants', 2);
    expect(group).toMatchObject({ type: 'MAP_LAYER', total: 4 });
    expect(group.results).toHaveLength(2);
    expect(group.results[0]).toMatchObject({ id: 'layer', scope: 'L1', data: { name: 'Hydrants' } });

    expect(await search('hydrants', 5, ['L2'])).toMatchObject([{ total: 1 }]);
    expect(await search('hydrants', 5, ['L1', 'L2'])).toEqual([]);
  });

  it('finds what’s stowed on a vehicle, and says which and where', async () => {
    const stowed = (id: string, name: string, extra: object = {}) =>
      record('STOWED_ITEM', id, {
        name,
        vehicleId: 'truck',
        category: 'POWER TOOLS',
        notes: '',
        places: [{ locker: 'Locker 2', shelf: 'Top', quantity: 1 }],
        equipmentId: null,
        ...extra,
      });
    await write('L1', [
      record('EQUIPMENT', 'truck', { name: 'KMA48', type: 'VEHICLE', status: 'IN_SERVICE', description: '' }),
      record('EQUIPMENT', 'vortex', { name: 'Vortex', type: 'TOOL', status: 'IN_SERVICE', description: '' }),
      stowed('grinder', 'M18 ANGLE GRINDER', { notes: 'Two spare discs' }),
      stowed('kit', 'VORTEX ARIZONA KIT', { equipmentId: 'vortex' }),
      stowed('old', 'OLD GRINDER', { equipmentId: 'deleted' }),
      stowed('orphan', 'GRINDER', { vehicleId: 'deleted' }),
    ]);

    const [group] = await search('grind');
    expect(group).toMatchObject({ type: 'STOWED_ITEM', total: 2 });
    expect(group.results.map((r) => r.id).sort()).toEqual(['grinder', 'old']);
    expect(group.results.map((r) => r.data)).toEqual([
      expect.objectContaining({ vehicle: { id: 'truck', name: 'KMA48' }, trackedAs: null }),
      expect.objectContaining({ vehicle: { id: 'truck', name: 'KMA48' }, trackedAs: null }),
    ]);
    for (const query of ['power grinder', 'grinder locker 2', 'grinder top', 'spare discs']) {
      expect(await ids(query)).toContain('grinder');
    }

    // What the unit tracks itself is found both ways, each saying where it is.
    const found = (await search('vortex')).flatMap((g) => g.results);
    expect(found.find((r) => r.type === 'STOWED_ITEM')?.data).toMatchObject({ trackedAs: 'vortex' });
    expect(found.find((r) => r.type === 'EQUIPMENT')?.data).toMatchObject({
      stowed: { item: { id: 'kit' }, vehicle: { name: 'KMA48' } },
    });
  });

  it('finds members by name and number, and nobody without something to look for', async () => {
    const names = async (query: string) => (await searchMembers(db, query, 5)).map((m) => m.firstName);
    expect(await names('oconnor')).toEqual(['Pat']);
    expect(await names('0412 345')).toEqual(['Pat']);
    expect(await names('-')).toEqual([]);
    expect(await names('')).toEqual([]);
  });
});
