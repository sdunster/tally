import { recordsQuery, toPage } from '../api';
import type { OfflineStore, PageWrite } from '../store';
import { syncAll, syncScope } from '../sync';
import {
  CursorExpiredError,
  ScopeForbiddenError,
  type FetchRecords,
  type RecordPage,
  type ScopeState,
  type StoredRecord,
  type SyncType,
} from '../types';

// An in-memory store, keeping each record's scope and generation as SQLite does.
function memoryStore() {
  const records = new Map<string, StoredRecord & { scope: string; generation: number }>();
  const states = new Map<string, ScopeState>();
  const key = (type: string, id: string) => `${type}/${id}`;
  const store: OfflineStore & { ids(scope: string): string[]; writes: PageWrite[] } = {
    writes: [],
    async scopes() {
      return [...states.values()];
    },
    async scope(scope) {
      return states.get(scope) ?? null;
    },
    async putState(state) {
      states.set(state.scope, state);
    },
    async writePage(w) {
      store.writes.push(w);
      for (const r of w.upserts) records.set(key(r.type, r.id), { ...r, scope: w.scope, generation: w.generation });
      for (const r of w.removed) records.delete(key(r.type, r.id));
      if (w.dropOlderThan != null) {
        for (const [k, r] of records) if (r.scope === w.scope && r.generation < w.dropOlderThan) records.delete(k);
      }
      states.set(w.scope, w.state);
    },
    async putRecord(scope, r) {
      records.set(key(r.type, r.id), { ...r, scope, generation: states.get(scope)?.generation ?? 0 });
    },
    async removeRecord(r) {
      records.delete(key(r.type, r.id));
    },
    async dropScope(scope) {
      for (const [k, r] of records) if (r.scope === scope) records.delete(k);
      states.delete(scope);
    },
    async clear() {
      records.clear();
      states.clear();
    },
    ids(scope) {
      return [...records.values()]
        .filter((r) => r.scope === scope)
        .map((r) => r.id)
        .sort();
    },
  };
  return store;
}

const pin = (id: string): StoredRecord => ({ type: 'MAP_PIN', id, data: { id } });

function page(overrides: Partial<RecordPage>): RecordPage {
  return { records: [], removed: [], nextCursor: 'c', hasMore: false, snapshotComplete: false, ...overrides };
}

// A fake feed: answers each request from a list of responses, recording the cursors asked
// with.
function feed(responses: (RecordPage | Error)[]) {
  const cursors: (string | null)[] = [];
  const fetch: FetchRecords = async ({ cursor }) => {
    cursors.push(cursor);
    const next = responses.shift();
    if (!next) throw new Error('No more responses');
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetch, cursors };
}

const UNIT = { scope: 'L1', name: 'Unit 1' };
const TYPES: SyncType[] = ['MAP_PIN'];
const OPTIONS = { pageSize: 2 };

describe('syncScope', () => {
  it('takes a snapshot, then reads changes and removals', async () => {
    const store = memoryStore();
    const first = feed([
      page({ records: [pin('a'), pin('b')], nextCursor: 's1', hasMore: true }),
      page({ records: [pin('c')], nextCursor: 'f1', hasMore: true, snapshotComplete: true }),
      page({ records: [], nextCursor: 'f2' }),
    ]);
    expect(await syncScope(store, first.fetch, UNIT, TYPES, OPTIONS)).toEqual({ scope: 'L1', ok: true });
    expect(first.cursors).toEqual([null, 's1', 'f1']);
    expect(store.ids('L1')).toEqual(['a', 'b', 'c']);
    const state = await store.scope('L1');
    expect(state).toMatchObject({ cursor: 'f2', generation: 1, snapshotting: false, types: 'MAP_PIN' });
    expect(state?.lastSyncedAt).not.toBeNull();

    const second = feed([page({ records: [pin('d')], removed: [{ type: 'MAP_PIN', id: 'a' }], nextCursor: 'f3' })]);
    await syncScope(store, second.fetch, UNIT, TYPES, OPTIONS);
    expect(second.cursors).toEqual(['f2']);
    expect(store.ids('L1')).toEqual(['b', 'c', 'd']);
  });

  it('resumes an interrupted snapshot where it stopped', async () => {
    const store = memoryStore();
    const broken = feed([page({ records: [pin('a')], nextCursor: 's1', hasMore: true }), new Error('Network down')]);
    await expect(syncScope(store, broken.fetch, UNIT, TYPES, OPTIONS)).rejects.toThrow('Network down');
    expect(await store.scope('L1')).toMatchObject({ cursor: 's1', snapshotting: true, generation: 0 });

    const resumed = feed([page({ records: [pin('b')], nextCursor: 'f1', snapshotComplete: true })]);
    await syncScope(store, resumed.fetch, UNIT, TYPES, OPTIONS);
    expect(resumed.cursors).toEqual(['s1']);
    expect(store.ids('L1')).toEqual(['a', 'b']);
    expect(await store.scope('L1')).toMatchObject({ generation: 1, snapshotting: false });
  });

  it('drops what a new snapshot doesn’t send once it completes', async () => {
    const store = memoryStore();
    await syncScope(
      store,
      feed([page({ records: [pin('a'), pin('b')], nextCursor: 'f1', snapshotComplete: true })]).fetch,
      UNIT,
      TYPES,
      OPTIONS,
    );
    // The server refuses the cursor: a new snapshot without `a`.
    const again = feed([
      new CursorExpiredError('expired'),
      page({ records: [pin('b')], nextCursor: 's1', hasMore: true }),
      page({ records: [pin('c')], nextCursor: 'f2', snapshotComplete: true }),
    ]);
    await syncScope(store, again.fetch, UNIT, TYPES, OPTIONS);
    expect(again.cursors).toEqual(['f1', null, 's1']);
    // `a` stays until the snapshot is complete, then goes.
    expect(store.writes.at(-2)?.dropOlderThan).toBeUndefined();
    expect(store.ids('L1')).toEqual(['b', 'c']);
    expect(await store.scope('L1')).toMatchObject({ generation: 2 });
  });

  it.each([
    ['its cursor expires', TYPES, [new CursorExpiredError('expired')], ['s1', null]],
    ['the types change', ['MAP_PIN', 'MAP_LAYER'] as SyncType[], [], [null]],
  ])('drops what an abandoned snapshot sent when %s', async (_, types, refusals, cursors) => {
    const store = memoryStore();
    const broken = feed([
      page({ records: [pin('a'), pin('b')], nextCursor: 's1', hasMore: true }),
      new Error('Network down'),
    ]);
    await expect(syncScope(store, broken.fetch, UNIT, TYPES, OPTIONS)).rejects.toThrow('Network down');

    // `a` was deleted in between: the new snapshot leaving it out is the only sign of that.
    const again = feed([...refusals, page({ records: [pin('b')], nextCursor: 'f1', snapshotComplete: true })]);
    await syncScope(store, again.fetch, UNIT, types, OPTIONS);
    expect(again.cursors).toEqual(cursors);
    expect(store.ids('L1')).toEqual(['b']);
    expect(await store.scope('L1')).toMatchObject({ cursor: 'f1', snapshotting: false });
  });

  it('gives up after a second expired cursor', async () => {
    const store = memoryStore();
    const fetch = feed([new CursorExpiredError('expired'), new CursorExpiredError('expired')]).fetch;
    await expect(syncScope(store, fetch, UNIT, TYPES, OPTIONS)).rejects.toThrow('expired');
  });

  it('drops a unit the user is no longer in', async () => {
    const store = memoryStore();
    await syncScope(
      store,
      feed([page({ records: [pin('a')], nextCursor: 'f1', snapshotComplete: true })]).fetch,
      UNIT,
      TYPES,
      OPTIONS,
    );
    const result = await syncScope(store, feed([new ScopeForbiddenError('no')]).fetch, UNIT, TYPES, OPTIONS);
    expect(result).toEqual({ scope: 'L1', ok: false, dropped: true });
    expect(store.ids('L1')).toEqual([]);
    expect(await store.scope('L1')).toBeNull();
  });

  it('starts a snapshot when the types change', async () => {
    const store = memoryStore();
    await syncScope(
      store,
      feed([page({ records: [pin('a')], nextCursor: 'f1', snapshotComplete: true })]).fetch,
      UNIT,
      TYPES,
      OPTIONS,
    );
    const more = feed([page({ records: [pin('a')], nextCursor: 'f2', snapshotComplete: true })]);
    await syncScope(store, more.fetch, UNIT, ['MAP_PIN', 'MAP_LAYER'], OPTIONS);
    expect(more.cursors).toEqual([null]);
    expect(await store.scope('L1')).toMatchObject({ types: 'MAP_LAYER,MAP_PIN' });
  });

  it('writes nothing once aborted mid-page', async () => {
    const store = memoryStore();
    const controller = new AbortController();
    const fetch: FetchRecords = async () => {
      controller.abort();
      return page({ records: [pin('a')], nextCursor: 'f1', snapshotComplete: true });
    };
    await expect(syncScope(store, fetch, UNIT, TYPES, { ...OPTIONS, signal: controller.signal })).rejects.toThrow(
      'Sync cancelled',
    );
    expect(store.writes).toEqual([]);
  });

  it('stops a feed that makes no progress', async () => {
    const store = memoryStore();
    await store.putState({
      scope: 'L1',
      name: 'Unit 1',
      types: 'MAP_PIN',
      cursor: 'same',
      generation: 1,
      snapshotting: false,
      lastSyncedAt: null,
    });
    const fetch = feed([page({ nextCursor: 'same', hasMore: true })]).fetch;
    await expect(syncScope(store, fetch, UNIT, TYPES, OPTIONS)).rejects.toThrow('no progress');
  });
});

describe('syncAll', () => {
  it('drops units the user left and carries on past a failure', async () => {
    const store = memoryStore();
    await syncScope(
      store,
      feed([page({ records: [pin('old')], nextCursor: 'f1', snapshotComplete: true })]).fetch,
      { scope: 'L0', name: 'Left' },
      TYPES,
      OPTIONS,
    );
    const responses: Record<string, (RecordPage | Error)[]> = {
      L1: [new Error('Server error')],
      L2: [page({ records: [pin('x')], nextCursor: 'f1', snapshotComplete: true })],
    };
    const fetch: FetchRecords = async ({ scope }) => {
      const next = responses[scope].shift()!;
      if (next instanceof Error) throw next;
      return next;
    };
    const turns: string[] = [];
    const results = await syncAll(
      store,
      fetch,
      [
        { scope: 'L1', name: 'One' },
        { scope: 'L2', name: 'Two' },
      ],
      () => TYPES,
      { ...OPTIONS, onScope: (scope) => turns.push(scope) },
    );
    expect(turns).toEqual(['L1', 'L2']);
    expect(results).toEqual([
      { scope: 'L1', ok: false, error: 'Server error' },
      { scope: 'L2', ok: true },
    ]);
    expect(store.ids('L0')).toEqual([]);
    expect(await store.scope('L0')).toBeNull();
    expect(store.ids('L2')).toEqual(['x']);
  });
});

describe('the feed query', () => {
  it('asks only for the requested types and reads them back', () => {
    const query = recordsQuery(['MAP_PIN', 'MEMBER']);
    expect(query).toContain('mapPins {');
    expect(query).toContain('members {');
    expect(query).not.toContain('equipment {');

    const result = toPage(
      {
        mapPins: [{ id: 'p1', title: 'Shed' }],
        members: [{ id: 'L1#u1', name: 'Sam' }],
        removed: [{ type: 'MAP_PIN', id: 'p2' }],
        nextCursor: 'c',
        hasMore: false,
        snapshotComplete: true,
      },
      ['MAP_PIN', 'MEMBER'],
    );
    expect(result.records).toEqual([
      { type: 'MAP_PIN', id: 'p1', data: { id: 'p1', title: 'Shed' } },
      { type: 'MEMBER', id: 'L1#u1', data: { id: 'L1#u1', name: 'Sam' } },
    ]);
    expect(result.removed).toEqual([{ type: 'MAP_PIN', id: 'p2' }]);
    expect(result.snapshotComplete).toBe(true);
  });
});
