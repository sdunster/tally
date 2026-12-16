import type { SQLiteDatabase } from 'expo-sqlite';

import { clearContacts, writeTransaction } from '@/contacts/db';
import { indexPins, indexRecord, indexRoles } from '@/search/indexing';

import { rebuildContacts } from './contacts';
import { clearFiles, writeRefs } from './files';
import { ALL_TYPES } from './registry';
import type { RemovedRecord, Scope, ScopeState, StoredRecord, SyncType } from './types';

// One page's changes, written together with the scope's new state.
export type PageWrite = {
  scope: Scope;
  upserts: StoredRecord[];
  removed: RemovedRecord[];
  // The generation the upserts are written with.
  generation: number;
  // A finished snapshot: drop the scope's records left at an older generation.
  dropOlderThan?: number;
  state: ScopeState;
};

// Where the offline copy is kept. SQLite on the device; tests use a fake.
export interface OfflineStore {
  scopes(): Promise<ScopeState[]>;
  scope(scope: Scope): Promise<ScopeState | null>;
  // Records the scope's state alone (a new cursor, a new name).
  putState(state: ScopeState): Promise<void>;
  // One page, atomically: an interrupted sync resumes from the last page written.
  writePage(write: PageWrite): Promise<void>;
  // A single record, as a mutation returned it, so a write shows before the next sync.
  putRecord(scope: Scope, record: StoredRecord): Promise<void>;
  // A single record the user just deleted.
  removeRecord(record: RemovedRecord): Promise<void>;
  // Drops a scope's records and state: a unit the user left.
  dropScope(scope: Scope): Promise<void>;
  // Everything: on signing out.
  clear(): Promise<void>;
}

type StateRow = {
  scope: string;
  name: string;
  types: string;
  cursor: string | null;
  generation: number;
  snapshotting: number;
  last_synced_at: number | null;
};

function toState(r: StateRow): ScopeState {
  return {
    scope: r.scope,
    name: r.name,
    types: r.types,
    cursor: r.cursor,
    generation: r.generation,
    snapshotting: r.snapshotting === 1,
    lastSyncedAt: r.last_synced_at,
  };
}

async function writeState(db: SQLiteDatabase, s: ScopeState) {
  await db.runAsync(
    `INSERT INTO offline_scopes (scope, name, types, cursor, generation, snapshotting, last_synced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (scope) DO UPDATE SET name = excluded.name, types = excluded.types, cursor = excluded.cursor,
       generation = excluded.generation, snapshotting = excluded.snapshotting, last_synced_at = excluded.last_synced_at`,
    [s.scope, s.name, s.types, s.cursor, s.generation, s.snapshotting ? 1 : 0, s.lastSyncedAt],
  );
}

async function upsert(db: SQLiteDatabase, scope: Scope, r: StoredRecord, generation: number) {
  await db.runAsync(
    `INSERT INTO offline_records (type, id, scope, data, generation) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (type, id) DO UPDATE SET scope = excluded.scope, data = excluded.data, generation = excluded.generation`,
    [r.type, r.id, scope, JSON.stringify(r.data), generation],
  );
  await writeRefs(db, r);
  await indexRecord(db, scope, r);
}

// The types Contacts keeps tables of its own for: see ./contacts.
const CONTACT_TYPES: SyncType[] = ['MEMBER', 'SHARED_CONTACT'];

function hasContacts(records: { type: SyncType }[]): boolean {
  return records.some((r) => CONTACT_TYPES.includes(r.type));
}

// Search finds a role by its people's names and a pin by its layer's, which can change
// without it. Indexes them again if any of these types did.
async function indexNames(txn: SQLiteDatabase, scope: Scope, types: Set<SyncType>) {
  if (types.has('ON_CALL_ROLE') || CONTACT_TYPES.some((t) => types.has(t))) await indexRoles(txn);
  if (types.has('MAP_PIN') || types.has('MAP_LAYER')) await indexPins(txn, scope);
}

export function sqliteStore(db: SQLiteDatabase): OfflineStore {
  return {
    async scopes() {
      return (await db.getAllAsync<StateRow>('SELECT * FROM offline_scopes ORDER BY name, scope')).map(toState);
    },
    async scope(scope) {
      const row = await db.getFirstAsync<StateRow>('SELECT * FROM offline_scopes WHERE scope = ?', [scope]);
      return row ? toState(row) : null;
    },
    async putState(state) {
      await writeTransaction(db, (txn) => writeState(txn, state));
    },
    async writePage(w) {
      await writeTransaction(db, async (txn) => {
        const before = await txn.getFirstAsync<StateRow>('SELECT * FROM offline_scopes WHERE scope = ?', [w.scope]);
        for (const r of w.upserts) await upsert(txn, w.scope, r, w.generation);
        for (const r of w.removed) {
          await txn.runAsync('DELETE FROM offline_records WHERE type = ? AND id = ? AND scope = ?', [
            r.type,
            r.id,
            w.scope,
          ]);
        }
        if (w.dropOlderThan != null) {
          await txn.runAsync('DELETE FROM offline_records WHERE scope = ? AND generation < ?', [
            w.scope,
            w.dropOlderThan,
          ]);
        }
        await writeState(txn, w.state);
        // A finished snapshot or first sync can drop contacts, and contacts show the unit's name.
        const firstSync = before?.last_synced_at == null && w.state.lastSyncedAt != null;
        if (
          hasContacts(w.upserts) ||
          hasContacts(w.removed) ||
          w.dropOlderThan != null ||
          firstSync ||
          (before != null && before.name !== w.state.name)
        ) {
          await rebuildContacts(txn);
        }
        // A finished snapshot can drop records of any type.
        const changed = w.dropOlderThan != null ? ALL_TYPES : [...w.upserts, ...w.removed].map((r) => r.type);
        await indexNames(txn, w.scope, new Set(changed));
      });
    },
    async putRecord(scope, record) {
      await writeTransaction(db, async (txn) => {
        const row = await txn.getFirstAsync<{ generation: number; snapshotting: number }>(
          'SELECT generation, snapshotting FROM offline_scopes WHERE scope = ?',
          [scope],
        );
        // Not one of the user's units (a super user can change others): nothing would keep it
        // up to date.
        if (!row) return;
        // During a snapshot, as one of its records: it may have passed this one's place already.
        await upsert(txn, scope, record, row.generation + (row.snapshotting ? 1 : 0));
        if (hasContacts([record])) await rebuildContacts(txn);
        await indexNames(txn, scope, new Set([record.type]));
      });
    },
    async removeRecord(record) {
      await writeTransaction(db, async (txn) => {
        const row = await txn.getFirstAsync<{ scope: Scope }>(
          'SELECT scope FROM offline_records WHERE type = ? AND id = ?',
          [record.type, record.id],
        );
        await txn.runAsync('DELETE FROM offline_records WHERE type = ? AND id = ?', [record.type, record.id]);
        if (hasContacts([record])) await rebuildContacts(txn);
        if (row) await indexNames(txn, row.scope, new Set([record.type]));
      });
    },
    async dropScope(scope) {
      await writeTransaction(db, async (txn) => {
        await txn.runAsync('DELETE FROM offline_records WHERE scope = ?', [scope]);
        await txn.runAsync('DELETE FROM offline_scopes WHERE scope = ?', [scope]);
        await rebuildContacts(txn);
      });
    },
    async clear() {
      await writeTransaction(db, async (txn) => {
        await txn.runAsync('DELETE FROM offline_records');
        await txn.runAsync('DELETE FROM offline_scopes');
        await clearFiles(txn);
        await clearContacts(txn);
      });
    },
  };
}

// A scope's records of one type, as the API returned them, or every scope's when `scope`
// is null.
export async function readRecords<T>(db: SQLiteDatabase, type: SyncType, scope: Scope | null): Promise<T[]> {
  const rows =
    scope == null
      ? await db.getAllAsync<{ data: string }>('SELECT data FROM offline_records WHERE type = ?', [type])
      : await db.getAllAsync<{ data: string }>('SELECT data FROM offline_records WHERE type = ? AND scope = ?', [
          type,
          scope,
        ]);
  return rows.map((r) => JSON.parse(r.data) as T);
}

// How many records of each type each scope has stored.
export type SavedCounts = Record<Scope, Partial<Record<SyncType, number>>>;

export async function countRecords(db: SQLiteDatabase): Promise<SavedCounts> {
  const rows = await db.getAllAsync<{ scope: Scope; type: SyncType; n: number }>(
    'SELECT scope, type, COUNT(*) AS n FROM offline_records GROUP BY scope, type',
  );
  const counts: SavedCounts = {};
  for (const { scope, type, n } of rows) (counts[scope] ??= {})[type] = n;
  return counts;
}

export async function readRecord<T>(db: SQLiteDatabase, type: SyncType, id: string): Promise<T | null> {
  const row = await db.getFirstAsync<{ data: string }>('SELECT data FROM offline_records WHERE type = ? AND id = ?', [
    type,
    id,
  ]);
  return row ? (JSON.parse(row.data) as T) : null;
}
