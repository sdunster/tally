import type { SQLiteDatabase } from 'expo-sqlite';

import {
  applyPage,
  countMembersByUnit,
  getContactsByIds,
  migrate,
  readSharedContacts,
  replaceSharedContacts,
  searchContacts,
} from '@/contacts/db';
import { testDatabase } from '@/testing/sqlite';

import { countRecords, readRecord, readRecords, sqliteStore, type OfflineStore } from '../store';
import { syncAll } from '../sync';
import {
  ScopeForbiddenError,
  type FetchRecords,
  type RecordPage,
  type ScopeInfo,
  type StoredRecord,
  type SyncMember,
  type SyncType,
} from '../types';

const TYPES: SyncType[] = ['MEMBER', 'SHARED_CONTACT', 'MAP_PIN'];
const KIAMA = { scope: 'L1', name: 'Kiama' };
const BERRY = { scope: 'L2', name: 'Berry' };

function member(unit: string, person: string, name: string, extra: Partial<SyncMember> = {}): StoredRecord {
  const [firstName, lastName] = name.split(' ');
  const id = `${unit}#${person}`;
  const data: SyncMember = {
    id,
    personId: person,
    locationId: unit,
    name,
    firstName,
    lastName,
    mobile: null,
    role: 'MEMBER',
    joinedAt: 1,
    ...extra,
  };
  return { type: 'MEMBER', id, data };
}

function shared(id: string, name: string, locationId: string | null): StoredRecord {
  return {
    type: 'SHARED_CONTACT',
    id,
    data: {
      id,
      name,
      description: '',
      phone: '0242 000 000',
      phoneCanSms: false,
      email: null,
      locationId,
      updatedAt: 5,
    },
  };
}

const pin = (id: string): StoredRecord => ({ type: 'MAP_PIN', id, data: { id } });

let cursor = 0;
function page(overrides: Partial<RecordPage>): RecordPage {
  return {
    records: [],
    removed: [],
    nextCursor: `c${++cursor}`,
    hasMore: false,
    snapshotComplete: false,
    ...overrides,
  };
}
const snapshot = (...records: StoredRecord[]) => page({ records, snapshotComplete: true });

describe('the SQLite store', () => {
  let db: SQLiteDatabase;
  let store: OfflineStore;
  beforeEach(async () => {
    db = testDatabase();
    await migrate(db);
    store = sqliteStore(db);
  });

  // Syncs each unit with the pages given for it, in turn.
  async function sync(scopes: ScopeInfo[], pages: Record<string, (RecordPage | Error)[]>) {
    const fetch: FetchRecords = async ({ scope }) => {
      const next = pages[scope].shift();
      if (!next || next instanceof Error) throw next ?? new Error('No more pages');
      return next;
    };
    return syncAll(store, fetch, scopes, () => TYPES, { pageSize: 100 });
  }
  const contact = async (id: string) => (await getContactsByIds(db, [id])).get(id);
  const names = async (query: string) => (await searchContacts(db, query, { limit: 50 })).map((c) => c.firstName);

  it('keeps records, updates and removes them, and drops what a new snapshot leaves out', async () => {
    await sync([KIAMA], { L1: [snapshot(pin('a'), pin('b'))] });
    expect(await readRecords(db, 'MAP_PIN', 'L1')).toEqual([{ id: 'a' }, { id: 'b' }]);

    await sync([KIAMA], { L1: [page({ records: [pin('c')], removed: [{ type: 'MAP_PIN', id: 'a' }] })] });
    expect(await readRecords(db, 'MAP_PIN', null)).toEqual([{ id: 'b' }, { id: 'c' }]);

    await store.putState({ ...(await store.scope('L1'))!, cursor: null });
    await sync([KIAMA], { L1: [snapshot(pin('c'))] });
    expect(await readRecords(db, 'MAP_PIN', 'L1')).toEqual([{ id: 'c' }]);
    expect(await readRecord(db, 'MAP_PIN', 'b')).toBeNull();
  });

  it('counts what each unit has saved, by type', async () => {
    expect(await countRecords(db)).toEqual({});
    await sync([KIAMA, BERRY], {
      L1: [snapshot(pin('a'), pin('b'), member('L1', 'p1', 'Sam Lee'))],
      L2: [snapshot(member('L2', 'p1', 'Sam Lee'))],
    });
    expect(await countRecords(db)).toEqual({ L1: { MAP_PIN: 2, MEMBER: 1 }, L2: { MEMBER: 1 } });
  });

  it('keeps a record saved during a snapshot that has passed its place', async () => {
    await expect(
      sync([KIAMA], { L1: [page({ records: [pin('m')], hasMore: true }), new Error('offline')] }),
    ).resolves.toEqual([{ scope: 'L1', ok: false, error: 'offline' }]);
    await store.putRecord('L1', pin('a'));
    await sync([KIAMA], { L1: [snapshot(pin('z'))] });
    expect(await readRecords(db, 'MAP_PIN', 'L1')).toEqual([{ id: 'a' }, { id: 'm' }, { id: 'z' }]);
  });

  it('makes one contact of a person in several units', async () => {
    await sync([KIAMA, BERRY], {
      L1: [
        snapshot(member('L1', 'p1', 'Sam Lee', { role: 'ADMIN', mobile: '0412 345 678' }), member('L1', 'p2', 'Jo Ng')),
      ],
      L2: [snapshot(member('L2', 'p1', 'Sam Lee', { mobile: '0412 345 678' }))],
    });
    const sam = await contact('p1');
    expect(sam).toMatchObject({
      firstName: 'Sam',
      lastName: 'Lee',
      mobile: '0412 345 678',
      unit: 'Berry',
      title: null,
    });
    expect(sam?.units.map((u) => [u.name, u.membershipType])).toEqual([
      ['Berry', 'Member'],
      ['Kiama', 'Admin'],
    ]);
    expect(await countMembersByUnit(db)).toEqual(
      new Map([
        ['L1', 2],
        ['L2', 1],
      ]),
    );
    expect(await names('sam')).toEqual(['Sam']);
    expect(await names('0412 345')).toEqual(['Sam']);
    expect(await names('kiama')).toEqual(['Jo', 'Sam']);
  });

  it('follows changes: a new name and number, leaving one unit, then the other', async () => {
    const both = [KIAMA, BERRY];
    await sync(both, {
      L1: [snapshot(member('L1', 'p1', 'Sam Lee'))],
      L2: [snapshot(member('L2', 'p1', 'Sam Lee'), member('L2', 'p2', 'Jo Ng'))],
    });
    const renamed = { mobile: '0400 000 111' };
    await sync(both, {
      L1: [page({ records: [member('L1', 'p1', 'Samira Lee', renamed)] })],
      L2: [page({ records: [member('L2', 'p1', 'Samira Lee', renamed)] })],
    });
    expect(await contact('p1')).toMatchObject({ firstName: 'Samira', mobile: '0400 000 111' });
    expect(await names('samira')).toEqual(['Samira']);

    await sync(both, { L1: [page({ removed: [{ type: 'MEMBER', id: 'L1#p1' }] })], L2: [page({})] });
    expect((await contact('p1'))?.units.map((u) => u.name)).toEqual(['Berry']);

    await sync(both, { L1: [page({})], L2: [page({ removed: [{ type: 'MEMBER', id: 'L2#p1' }] })] });
    expect(await contact('p1')).toBeUndefined();
    expect(await names('samira')).toEqual([]);
    expect(await names('jo')).toEqual(['Jo']);
  });

  it('shows a unit’s new name on its members', async () => {
    await sync([KIAMA], { L1: [snapshot(member('L1', 'p1', 'Sam Lee'))] });
    await sync([{ ...KIAMA, name: 'Kiama SES' }], { L1: [page({})] });
    expect((await contact('p1'))?.unit).toBe('Kiama SES');
  });

  it('drops the contacts of a unit the user left', async () => {
    const pages = () => ({
      L1: [snapshot(member('L1', 'p1', 'Sam Lee'))],
      L2: [snapshot(member('L2', 'p2', 'Jo Ng'), shared('s2', 'Shed', 'L2'))] as (RecordPage | Error)[],
    });
    await sync([KIAMA, BERRY], pages());
    await sync([KIAMA], { L1: [page({})] });
    expect(await contact('p2')).toBeUndefined();
    expect(await contact('p1')).toBeDefined();
    expect(await readSharedContacts(db)).toEqual([]);

    await sync([KIAMA, BERRY], { ...pages(), L1: [page({})] });
    await sync([KIAMA, BERRY], { L1: [page({})], L2: [new ScopeForbiddenError('no')] });
    expect(await contact('p2')).toBeUndefined();
  });

  it('keeps contacts saved by an older version until every unit has synced', async () => {
    await applyPage(
      db,
      [
        { id: 'p2', firstName: 'Jo', lastName: 'Ng', locationId: 'L2', unit: 'Berry' },
        { id: 'gone', firstName: 'Al', lastName: 'Old', locationId: 'L1', unit: 'Kiama' },
      ],
      3,
    );
    await replaceSharedContacts(db, [{ id: 's9', name: 'Old', phoneCanSms: false, updatedAt: 1 }]);

    await sync([KIAMA, BERRY], {
      L1: [snapshot(member('L1', 'p1', 'Sam Lee'), shared('s1', 'Duty phone', 'L1'))],
      L2: [new Error('offline')],
    });
    expect(await names('jo')).toEqual(['Jo']);
    expect(await names('sam')).toEqual(['Sam']);
    expect((await readSharedContacts(db)).map((c) => c.id)).toEqual(['s1', 's9']);

    await sync([KIAMA, BERRY], { L1: [page({})], L2: [snapshot(member('L2', 'p2', 'Jo Ng'))] });
    expect(await names('jo')).toEqual(['Jo']);
    expect(await contact('gone')).toBeUndefined();
    expect((await readSharedContacts(db)).map((c) => c.id)).toEqual(['s1']);
  });

  it('shows a saved or deleted shared contact before the next sync', async () => {
    await sync([KIAMA], { L1: [snapshot(shared('s1', 'Shed', 'L1'))] });
    await store.putRecord('L1', shared('s2', 'Duty phone', 'L1'));
    expect((await readSharedContacts(db)).map((c) => c.name)).toEqual(['Duty phone', 'Shed']);
    await store.removeRecord({ type: 'SHARED_CONTACT', id: 's1' });
    expect((await readSharedContacts(db)).map((c) => c.name)).toEqual(['Duty phone']);
  });

  it('empties everything on signing out', async () => {
    await sync([KIAMA], { L1: [snapshot(member('L1', 'p1', 'Sam Lee'), shared('s1', 'Shed', 'L1'), pin('a'))] });
    await store.clear();
    expect(await store.scopes()).toEqual([]);
    expect(await readRecords(db, 'MAP_PIN', null)).toEqual([]);
    expect(await contact('p1')).toBeUndefined();
    expect(await names('sam')).toEqual([]);
    expect(await readSharedContacts(db)).toEqual([]);
  });
});
