import type { SQLiteDatabase } from 'expo-sqlite';

import type { MapLayer, MapPin } from '@/map/types';
import type { Scope, StoredRecord, SyncMember, SyncType } from '@/offline/types';
import type { OnCallPerson, OnCallRole } from '@/oncall/types';
import type { SharedContact } from '@/sharedcontacts/types';

import { searchText } from './text';

// Keeps Search's index in step with the offline copy. `migrate` in contacts/db.ts calls
// this, so nothing here may import that file. Everything must run inside the transaction
// that changed the records. Deleting a record takes it out of the index by itself (a
// trigger, below).

// Creates the index's tables, empty. Only for the migration that added them: change them in
// a new one.
export async function createSearchTables(txn: SQLiteDatabase) {
  // offline_records has no rowid for an FTS index to use, so the text has its own table.
  // The explicit INTEGER PRIMARY KEY keeps rowids stable across VACUUM, as for contacts.
  await txn.execAsync(`
    CREATE TABLE offline_search (
      rowid INTEGER PRIMARY KEY,
      type TEXT NOT NULL,
      id TEXT NOT NULL,
      scope TEXT NOT NULL,
      title TEXT NOT NULL,
      keywords TEXT NOT NULL,
      body TEXT NOT NULL,
      UNIQUE (type, id)
    );
    CREATE TRIGGER offline_records_search_ad AFTER DELETE ON offline_records BEGIN
      DELETE FROM offline_search WHERE type = old.type AND id = old.id;
    END;
  `);
  // Missing from the web build, as for contacts: search falls back to LIKE.
  try {
    await txn.execAsync(`
      CREATE VIRTUAL TABLE offline_search_fts USING fts5(
        title, keywords, body,
        content='offline_search', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
      );
      CREATE TRIGGER offline_search_ai AFTER INSERT ON offline_search BEGIN
        INSERT INTO offline_search_fts (rowid, title, keywords, body)
          VALUES (new.rowid, new.title, new.keywords, new.body);
      END;
      CREATE TRIGGER offline_search_ad AFTER DELETE ON offline_search BEGIN
        INSERT INTO offline_search_fts (offline_search_fts, rowid, title, keywords, body)
          VALUES ('delete', old.rowid, old.title, old.keywords, old.body);
      END;
      CREATE TRIGGER offline_search_au AFTER UPDATE OF title, keywords, body ON offline_search BEGIN
        INSERT INTO offline_search_fts (offline_search_fts, rowid, title, keywords, body)
          VALUES ('delete', old.rowid, old.title, old.keywords, old.body);
        INSERT INTO offline_search_fts (rowid, title, keywords, body)
          VALUES (new.rowid, new.title, new.keywords, new.body);
      END;
    `);
  } catch {
    // No FTS5 on this platform.
  }
}

// Adds a record, or replaces what it's found by. Nothing is written if that's the same.
export async function indexRecord(txn: SQLiteDatabase, scope: Scope, record: StoredRecord) {
  const text = searchText(record);
  if (!text) return;
  await txn.runAsync(
    `INSERT INTO offline_search (type, id, scope, title, keywords, body) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (type, id) DO UPDATE SET
       scope = excluded.scope, title = excluded.title, keywords = excluded.keywords, body = excluded.body
     WHERE (scope, title, keywords, body) IS NOT (excluded.scope, excluded.title, excluded.keywords, excluded.body)`,
    [record.type, record.id, scope, text.title, text.keywords, text.body],
  );
}

type Stored<T> = { id: string; scope: Scope; data: T };

async function stored<T>(db: SQLiteDatabase, type: SyncType, scope?: Scope): Promise<Stored<T>[]> {
  const rows = await db.getAllAsync<Stored<string>>(
    `SELECT id, scope, data FROM offline_records WHERE type = ?${scope == null ? '' : ' AND scope = ?'}`,
    scope == null ? [type] : [type, scope],
  );
  return rows.map((r) => ({ ...r, data: JSON.parse(r.data) as T }));
}

// Gives on-call roles their people's current names: a role is stored with the names as they
// were when it last changed. Anyone no longer stored keeps the name they had.
export async function roleNamer(db: SQLiteDatabase): Promise<(role: OnCallRole) => OnCallRole> {
  const names = new Map([
    ...(await stored<SyncMember>(db, 'MEMBER')).map(({ data: m }): [string, string] => [
      `MEMBER ${m.personId}`,
      m.name,
    ]),
    ...(await stored<SharedContact>(db, 'SHARED_CONTACT')).map(({ data: c }): [string, string] => [
      `CONTACT ${c.id}`,
      c.name,
    ]),
  ]);
  const named = (p: OnCallPerson): OnCallPerson => ({ ...p, name: names.get(`${p.kind} ${p.id}`) ?? p.name });
  return (role) => ({
    ...role,
    primary: role.primary && named(role.primary),
    secondaries: (role.secondaries ?? []).map(named),
  });
}

// Indexes the on-call roles again with their people's current names. It does every unit's, as
// a person can be in several and a statewide contact in any.
export async function indexRoles(txn: SQLiteDatabase) {
  const roles = await stored<OnCallRole>(txn, 'ON_CALL_ROLE');
  if (!roles.length) return;
  const named = await roleNamer(txn);
  for (const { id, scope, data } of roles) {
    await indexRecord(txn, scope, { type: 'ON_CALL_ROLE', id, data: named(data) });
  }
}

// Indexes a unit's pins again with their layers' current names, as `indexRoles` does.
// Deleting a layer leaves its pins without one, but until the unit's first sync finishes, a
// missing layer may only be not here yet.
export async function indexPins(txn: SQLiteDatabase, scope: Scope) {
  const pins = await stored<MapPin>(txn, 'MAP_PIN', scope);
  if (!pins.length) return;
  const state = await txn.getFirstAsync<{ last_synced_at: number | null }>(
    'SELECT last_synced_at FROM offline_scopes WHERE scope = ?',
    [scope],
  );
  const layers = new Map((await stored<MapLayer>(txn, 'MAP_LAYER', scope)).map((l) => [l.id, l.data]));
  for (const { id, data } of pins) {
    const layer = data.layer && (layers.get(data.layer.id) ?? (state?.last_synced_at == null ? data.layer : null));
    await indexRecord(txn, scope, { type: 'MAP_PIN', id, data: { ...data, layer } });
  }
}

// Indexes everything stored: for a migration that adds the index or changes what's in it.
export async function rebuildSearchIndex(txn: SQLiteDatabase) {
  await txn.runAsync('DELETE FROM offline_search');
  // One type at a time, so a long list of documents isn't all in memory with the rest.
  const types = await txn.getAllAsync<{ type: SyncType }>('SELECT DISTINCT type FROM offline_records');
  for (const { type } of types) {
    if (type === 'MEMBER' || type === 'ON_CALL_ROLE' || type === 'MAP_PIN') continue;
    for (const { id, scope, data } of await stored(txn, type)) await indexRecord(txn, scope, { type, id, data });
  }
  await indexRoles(txn);
  const scopes = await txn.getAllAsync<{ scope: Scope }>(
    "SELECT DISTINCT scope FROM offline_records WHERE type = 'MAP_PIN'",
  );
  for (const { scope } of scopes) await indexPins(txn, scope);
}
