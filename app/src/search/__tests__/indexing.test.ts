import type { SQLiteDatabase } from 'expo-sqlite';

import { migrate } from '@/contacts/db';
import { sqliteStore, type OfflineStore } from '@/offline/store';
import type { ScopeState, StoredRecord, SyncType } from '@/offline/types';
import { testDatabase } from '@/testing/sqlite';

import { searchText } from '../text';

const record = (type: SyncType, id: string, data: object): StoredRecord => ({ type, id, data: { id, ...data } });
const member = (unit: string, person: string, name: string) =>
  record('MEMBER', `${unit}#${person}`, { personId: person, locationId: unit, name, firstName: name, lastName: '' });
const role = (id: string, people: object[]) =>
  record('ON_CALL_ROLE', id, {
    name: 'Duty Officer',
    description: '',
    primary: people[0],
    secondaries: people.slice(1),
  });
const pin = (id: string, layer: object | null) => record('MAP_PIN', id, { title: 'Gate', note: '', layer });

const state = (scope: string, extra: Partial<ScopeState> = {}): ScopeState => ({
  scope,
  name: scope,
  types: '',
  cursor: 'c',
  generation: 1,
  snapshotting: false,
  lastSyncedAt: 1,
  ...extra,
});

describe('the search index', () => {
  let db: SQLiteDatabase;
  let store: OfflineStore;
  beforeEach(async () => {
    db = testDatabase();
    await migrate(db);
    store = sqliteStore(db);
  });

  const write = (
    scope: string,
    upserts: StoredRecord[],
    extra: Partial<Parameters<OfflineStore['writePage']>[0]> = {},
  ) => store.writePage({ scope, upserts, removed: [], generation: 1, state: state(scope), ...extra });
  const find = async (match: string) =>
    (
      await db.getAllAsync<{ id: string }>(
        `SELECT id FROM offline_search WHERE rowid IN
           (SELECT rowid FROM offline_search_fts WHERE offline_search_fts MATCH ?) ORDER BY id`,
        [match],
      )
    ).map((r) => r.id);
  // Fails if the index and the text it's for have come apart.
  const check = () =>
    db.execAsync("INSERT INTO offline_search_fts (offline_search_fts, rank) VALUES ('integrity-check', 1)");
  afterEach(() => check());

  it('replaces the old text when a record changes, from a sync or the person’s own edit', async () => {
    await write('L1', [record('EQUIPMENT', 'e', { name: 'Pump' })]);
    await write('L1', [record('EQUIPMENT', 'e', { name: 'Generator' })]);
    expect(await find('pump')).toEqual([]);
    expect(await find('generator')).toEqual(['e']);
    await store.putRecord('L1', record('EQUIPMENT', 'e', { name: 'Chainsaw' }));
    expect(await find('generator')).toEqual([]);
    expect(await find('chainsaw')).toEqual(['e']);
  });

  it('leaves members to Contacts', async () => {
    await write('L1', [member('L1', 'p1', 'Sam')]);
    expect(await find('sam')).toEqual([]);
  });

  it('drops a record however it’s deleted', async () => {
    const pumps = (...ids: string[]) => ids.map((id) => record('EQUIPMENT', id, { name: 'Pump' }));
    await write('L1', pumps('a', 'b', 'c', 'd'));
    await write('L2', pumps('x'));
    await write('L3', pumps('y'));

    await write('L1', [], { removed: [{ type: 'EQUIPMENT', id: 'a' }] });
    expect(await find('pump')).toEqual(['b', 'c', 'd', 'x', 'y']);
    await store.removeRecord({ type: 'EQUIPMENT', id: 'b' });
    expect(await find('pump')).toEqual(['c', 'd', 'x', 'y']);
    await write('L1', pumps('c'), { generation: 2, dropOlderThan: 2 });
    expect(await find('pump')).toEqual(['c', 'x', 'y']);
    await store.dropScope('L2');
    expect(await find('pump')).toEqual(['c', 'y']);
    await store.clear();
    expect(await find('pump')).toEqual([]);
    expect(await db.getAllAsync('SELECT * FROM offline_search')).toEqual([]);
  });

  it('finds a role by its people’s current names, whichever unit they’re stored with', async () => {
    await write('L1', [
      role('r', [
        { kind: 'MEMBER', id: 'p1', name: 'Sam' },
        { kind: 'CONTACT', id: 's1', name: 'Depot' },
        { kind: 'TEXT', id: null, name: 'Whoever' },
      ]),
    ]);
    expect(await find('sam')).toEqual(['r']);

    await write('L2', [member('L2', 'p1', 'Alex')]);
    expect(await find('sam')).toEqual([]);
    expect(await find('alex depot whoever')).toEqual(['r']);

    await write('instance#1', [record('SHARED_CONTACT', 's1', { name: 'Warehouse' })]);
    expect(await find('depot')).toEqual([]);
    expect(await find('warehouse')).toEqual(['r', 's1']);

    // A change to the role itself still comes with the names it was saved with.
    await write('L1', [role('r', [{ kind: 'MEMBER', id: 'p1', name: 'Sam' }])]);
    expect(await find('sam')).toEqual([]);
    expect(await find('alex')).toEqual(['r']);
  });

  it('finds a pin by its layer’s current name, and not by a deleted layer', async () => {
    await write('L1', [record('MAP_LAYER', 'l1', { name: 'Floods' }), pin('p', { id: 'l1', name: 'Floods' })]);
    await store.putRecord('L1', record('MAP_LAYER', 'l1', { name: 'Rivers' }));
    expect(await find('floods')).toEqual([]);
    expect(await find('rivers')).toEqual(['l1', 'p']);
    await store.removeRecord({ type: 'MAP_LAYER', id: 'l1' });
    expect(await find('rivers')).toEqual([]);
    expect(await find('gate')).toEqual(['p']);
  });

  it('keeps a layer’s name until the first sync says whether it’s there', async () => {
    const layer = { id: 'l1', name: 'Floods' };
    await write('L1', [pin('p', layer)], { state: state('L1', { snapshotting: true, lastSyncedAt: null }) });
    expect(await find('floods')).toEqual(['p']);
    await write('L1', [], { dropOlderThan: 1 });
    expect(await find('floods')).toEqual([]);
  });

  describe('migrating from version 8', () => {
    beforeEach(async () => {
      await write('L1', [
        record('DOCUMENT', 'd', { title: 'Storm plan', content: '**Sandbags** first' }),
        record('MAP_LAYER', 'l1', { name: 'Rivers' }),
        pin('p', { id: 'l1', name: 'Floods' }),
        member('L1', 'p1', 'Alex'),
        role('r', [{ kind: 'MEMBER', id: 'p1', name: 'Sam' }]),
        // As an older version of the app may have stored them.
        ...(
          [
            'SHARED_CONTACT',
            'EQUIPMENT',
            'DOCUMENT',
            'DOCUMENT_FOLDER',
            'CHECKLIST',
            'ON_CALL_ROLE',
            'MAP_PIN',
          ] as const
        ).map((type) => record(type, `bare ${type}`, {})),
      ]);
      await db.execAsync(`
        DROP TRIGGER offline_records_search_ad;
        DROP TABLE offline_search_fts;
        DROP TABLE offline_search;
        PRAGMA user_version = 8;
      `);
    });

    it('fills the index from what’s stored, with current names', async () => {
      await migrate(db);
      expect(await find('sandbags')).toEqual(['d']);
      expect(await find('rivers')).toEqual(['l1', 'p']);
      expect(await find('alex')).toEqual(['r']);
      expect(await find('floods OR sam')).toEqual([]);
      await store.removeRecord({ type: 'DOCUMENT', id: 'd' });
      expect(await find('sandbags')).toEqual([]);
    });

    it('starts again after being stopped partway', async () => {
      const run = db.runAsync;
      db.runAsync = (() => Promise.reject(new Error('stopped'))) as typeof db.runAsync;
      await expect(migrate(db)).rejects.toThrow('stopped');
      db.runAsync = run;
      await migrate(db);
      expect(await find('sandbags')).toEqual(['d']);
    });
  });
});

describe('searchText', () => {
  it('takes each type’s text', () => {
    const text = (type: SyncType, data: object) => searchText({ type, data });
    expect(
      text('SHARED_CONTACT', { name: 'Duty phone', phone: '0412 345 678', email: 'a@b.c', description: 'After hours' }),
    ).toEqual({ title: 'Duty phone', keywords: '0412345678 61412345678 a@b.c', body: 'After hours' });
    expect(text('EQUIPMENT', { name: 'Kiama 56', type: 'VEHICLE', status: 'HAS_ISSUE', description: 'Hilux' })).toEqual(
      { title: 'Kiama 56', keywords: 'Vehicle Has an issue', body: 'Hilux' },
    );
    expect(
      text('DOCUMENT', { title: 'Plan', content: '# Storms\n\nUse **sandbags**', file: { fileName: 'plan.pdf' } }),
    ).toEqual({ title: 'Plan', keywords: 'plan.pdf', body: 'Storms\n\nUse sandbags' });
    expect(text('DOCUMENT_FOLDER', { name: 'Training' })).toEqual({ title: 'Training', keywords: '', body: '' });
    expect(text('CHECKLIST', { name: 'Pre-start', description: 'Weekly', items: ['Oil', 'Tyres'] })).toEqual({
      title: 'Pre-start',
      keywords: 'prestart',
      body: 'Weekly\nOil\nTyres',
    });
    expect(
      text('ON_CALL_ROLE', {
        name: 'Duty Officer',
        phone: '+61 412 345 678',
        primary: { name: 'Pat O’Connor' },
        secondaries: [{ name: 'Zoë Ng' }],
        description: 'Nights',
      }),
    ).toEqual({
      title: 'Duty Officer',
      keywords: '61412345678 0412345678 Pat O’Connor Zoë Ng oconnor zoe',
      body: 'Nights',
    });
    expect(
      text('MAP_PIN', { title: 'Gate', type: 'ACCESS', address: '1 Main St', layer: { name: 'Keys' }, note: 'Code' }),
    ).toEqual({ title: 'Gate', keywords: 'Access 1 Main St Keys', body: 'Code' });
    expect(text('MAP_LAYER', { name: 'Keys' })).toEqual({ title: 'Keys', keywords: '', body: '' });
    expect(text('MEMBER', { name: 'Sam' })).toBeNull();
  });
});
