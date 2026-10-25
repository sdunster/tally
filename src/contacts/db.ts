import type { SQLiteDatabase, SQLiteOpenOptions } from 'expo-sqlite';
import { Platform } from 'react-native';

import type { Contact, RemoteContact } from './types';

export const DATABASE_NAME = 'tally.db';

// expo-sqlite before 58.0.9 finalizes every open statement before closing a connection,
// including the ones FTS5 owns, which SQLite then frees again: a native crash whenever a
// connection that touched contacts_fts closes (expo/expo#38168). Our own statements are
// always finalized explicitly, so the sweep isn't needed. Module-level so the
// SQLiteProvider options stay referentially stable and don't reopen the database.
export const DATABASE_OPTIONS: SQLiteOpenOptions = { finalizeUnusedStatementsBeforeClosing: false };

// Bump when the schema changes and add a step to `migrate`.
const SCHEMA_VERSION = 3;

// Runs from <SQLiteProvider onInit>, before any screen reads the database.
export async function migrate(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version >= SCHEMA_VERSION) return;

  if (version === 0) {
    // An explicit INTEGER PRIMARY KEY keeps rowids stable across VACUUM, which the
    // external-content FTS index relies on.
    await db.execAsync(`
      CREATE TABLE contacts (
        rowid INTEGER PRIMARY KEY,
        id TEXT NOT NULL UNIQUE,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        preferred_name TEXT,
        member_number TEXT,
        location_id TEXT,
        unit TEXT,
        role TEXT,
        mobile TEXT,
        email TEXT,
        updated_at INTEGER NOT NULL DEFAULT 0,
        sort_key TEXT NOT NULL,
        search_text TEXT NOT NULL,
        generation INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX contacts_sort ON contacts (sort_key, id);
      CREATE INDEX contacts_generation ON contacts (generation);
      CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT);
    `);
    // FTS5 is compiled into expo-sqlite on iOS and Android but not into the web build;
    // without it, search falls back to LIKE (fine for the web preview).
    try {
      await db.execAsync(`
        CREATE VIRTUAL TABLE contacts_fts USING fts5(
          search_text, content='contacts', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
        );
        CREATE TRIGGER contacts_ai AFTER INSERT ON contacts BEGIN
          INSERT INTO contacts_fts (rowid, search_text) VALUES (new.rowid, new.search_text);
        END;
        CREATE TRIGGER contacts_ad AFTER DELETE ON contacts BEGIN
          INSERT INTO contacts_fts (contacts_fts, rowid, search_text) VALUES ('delete', old.rowid, old.search_text);
        END;
        CREATE TRIGGER contacts_au AFTER UPDATE OF search_text ON contacts BEGIN
          INSERT INTO contacts_fts (contacts_fts, rowid, search_text) VALUES ('delete', old.rowid, old.search_text);
          INSERT INTO contacts_fts (rowid, search_text) VALUES (new.rowid, new.search_text);
        END;
      `);
    } catch {
      // No FTS5 on this platform.
    }
    version = 1;
  }

  if (version === 1) {
    // The tab bar: how often each app is opened, and which app is in each slot.
    await db.execAsync(`
      CREATE TABLE app_usage (
        app TEXT PRIMARY KEY NOT NULL,
        score REAL NOT NULL,
        at INTEGER NOT NULL
      );
      CREATE TABLE tab_slots (
        position INTEGER PRIMARY KEY NOT NULL,
        app TEXT NOT NULL,
        pinned INTEGER NOT NULL
      );
    `);
    version = 2;
  }

  if (version === 2) {
    // The WiFi networks downloaded from SESLogin, as one row: see src/wifi/db.ts.
    await db.execAsync(`
      CREATE TABLE wifi (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        version TEXT NOT NULL,
        networks TEXT NOT NULL
      );
    `);
    version = 3;
  }

  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

const ftsCache = new WeakMap<SQLiteDatabase, Promise<boolean>>();
function hasFts(db: SQLiteDatabase): Promise<boolean> {
  let cached = ftsCache.get(db);
  if (!cached) {
    cached = db
      .getFirstAsync("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'contacts_fts'")
      .then((r) => r != null);
    ftsCache.set(db, cached);
  }
  return cached;
}

// Exclusive transactions stop other async queries interleaving with a sync write, but
// they aren't available on web.
export async function writeTransaction(db: SQLiteDatabase, task: (txn: SQLiteDatabase) => Promise<void>) {
  if (Platform.OS === 'web') {
    await db.withTransactionAsync(() => task(db));
  } else {
    await db.withExclusiveTransactionAsync((txn) => task(txn));
  }
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function digits(s: string): string {
  return s.replace(/\D/g, '');
}

// Everything a search can match, lowercased. Phone numbers are stored as bare digits
// in both local (04…) and international (614…) form so either prefix matches, and
// names with punctuation also get a squashed form ("O’Connor" → "oconnor").
export function buildSearchText(c: Contact): string {
  const parts: string[] = [c.firstName, c.lastName, c.preferredName ?? '', c.unit ?? '', c.role ?? '', c.email ?? ''];
  for (const name of [c.firstName, c.lastName, c.preferredName ?? '']) {
    const squashed = fold(name).replace(/[^\p{L}\p{N}]/gu, '');
    if (squashed && squashed !== fold(name)) parts.push(squashed);
  }
  if (c.memberNumber) parts.push(c.memberNumber);
  if (c.mobile) {
    const d = digits(c.mobile);
    parts.push(d);
    if (d.startsWith('61')) parts.push('0' + d.slice(2));
    else if (d.startsWith('0')) parts.push('61' + d.slice(1));
  }
  return fold(parts.filter(Boolean).join(' '));
}

export function sortKey(c: Contact): string {
  return fold(`${c.preferredName || c.firstName} ${c.lastName} ${c.id}`);
}

const UPSERT_SQL = `
  INSERT INTO contacts (
    id, first_name, last_name, preferred_name, member_number, location_id, unit, role, mobile, email,
    updated_at, sort_key, search_text, generation
  ) VALUES ($id, $first, $last, $preferred, $number, $location, $unit, $role, $mobile, $email,
    $updated, $sort, $search, $generation)
  ON CONFLICT (id) DO UPDATE SET
    first_name = excluded.first_name, last_name = excluded.last_name, preferred_name = excluded.preferred_name,
    member_number = excluded.member_number, location_id = excluded.location_id, unit = excluded.unit,
    role = excluded.role, mobile = excluded.mobile, email = excluded.email, updated_at = excluded.updated_at,
    sort_key = excluded.sort_key, search_text = excluded.search_text, generation = excluded.generation`;

// Applies one page from the sync endpoint. Must run inside a transaction.
export async function applyPage(txn: SQLiteDatabase, items: RemoteContact[], generation: number) {
  const upsert = await txn.prepareAsync(UPSERT_SQL);
  const remove = await txn.prepareAsync('DELETE FROM contacts WHERE id = ?');
  try {
    for (const item of items) {
      if (item.deleted) {
        await remove.executeAsync(item.id);
        continue;
      }
      const c: Contact = {
        id: item.id,
        firstName: item.firstName ?? '',
        lastName: item.lastName ?? '',
        preferredName: item.preferredName || null,
        memberNumber: item.memberNumber || null,
        locationId: item.locationId || null,
        unit: item.unit || null,
        role: item.role || null,
        mobile: item.mobile || null,
        email: item.email || null,
      };
      await upsert.executeAsync({
        $id: c.id,
        $first: c.firstName,
        $last: c.lastName,
        $preferred: c.preferredName,
        $number: c.memberNumber,
        $location: c.locationId,
        $unit: c.unit,
        $role: c.role,
        $mobile: c.mobile,
        $email: c.email,
        $updated: item.updatedAt ?? 0,
        $sort: sortKey(c),
        $search: buildSearchText(c),
        $generation: generation,
      });
    }
  } finally {
    await Promise.all([upsert.finalizeAsync(), remove.finalizeAsync()]);
  }
}

// After a full sync, anything not delivered in it no longer exists on the server.
export async function deleteOlderGenerations(txn: SQLiteDatabase, generation: number) {
  await txn.runAsync('DELETE FROM contacts WHERE generation < ?', generation);
}

export async function clearContacts(db: SQLiteDatabase) {
  await writeTransaction(db, async (txn) => {
    await txn.execAsync('DELETE FROM contacts; DELETE FROM sync_state;');
  });
}

export async function countContacts(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM contacts');
  return row?.n ?? 0;
}

export async function getState(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string | null }>('SELECT value FROM sync_state WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setState(db: SQLiteDatabase, values: Record<string, string | number | null>) {
  for (const [key, value] of Object.entries(values)) {
    if (value == null) await db.runAsync('DELETE FROM sync_state WHERE key = ?', key);
    else await db.runAsync('INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)', key, String(value));
  }
}

type Row = {
  id: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  member_number: string | null;
  location_id: string | null;
  unit: string | null;
  role: string | null;
  mobile: string | null;
  email: string | null;
  sort_key: string;
};

export type ContactRow = Contact & { sortKey: string };

function fromRow(r: Row): ContactRow {
  return {
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    preferredName: r.preferred_name,
    memberNumber: r.member_number,
    locationId: r.location_id,
    unit: r.unit,
    role: r.role,
    mobile: r.mobile,
    email: r.email,
    sortKey: r.sort_key,
  };
}

// Splits a search box entry into terms. A query that looks like a phone number is
// treated as one run of digits so "0412 345" matches "0412345678".
export function searchTerms(query: string): string[] {
  const q = fold(query.trim());
  if (!q) return [];
  if (/^[+\d\s()-]+$/.test(q) && digits(q).length >= 3) return [digits(q)];
  // Drop terms with nothing searchable in them (a lone "-" would be an FTS syntax error).
  return q.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t));
}

function ftsQuery(terms: string[]): string {
  return terms.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' ');
}

const COLUMNS = `id, first_name, last_name, preferred_name, member_number, location_id, unit, role, mobile, email, sort_key`;

// Returns contacts in name order, `limit` at a time. Pass the last row of the previous
// page as `after` to continue (keyset pagination, so it stays fast deep into the list).
export async function searchContacts(
  db: SQLiteDatabase,
  query: string,
  { limit, after }: { limit: number; after?: ContactRow },
): Promise<ContactRow[]> {
  const terms = searchTerms(query);
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (terms.length) {
    if (await hasFts(db)) {
      where.push('rowid IN (SELECT rowid FROM contacts_fts WHERE contacts_fts MATCH ?)');
      params.push(ftsQuery(terms));
    } else {
      for (const t of terms) {
        where.push("search_text LIKE ? ESCAPE '\\'");
        // Apostrophes are dropped to hit the squashed name form ("o'connor" → "oconnor").
        const plain = t.replace(/['’]/g, '');
        params.push(`%${plain.replace(/[\\%_]/g, (m) => '\\' + m)}%`);
      }
    }
  }
  if (after) {
    where.push('(sort_key, id) > (?, ?)');
    params.push(after.sortKey, after.id);
  }

  const sql = `SELECT ${COLUMNS} FROM contacts ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY sort_key, id LIMIT ?`;
  params.push(limit);
  const rows = await db.getAllAsync<Row>(sql, params);
  return rows.map(fromRow);
}

// The contacts with these IDs that are stored locally, by ID.
export async function getContactsByIds(db: SQLiteDatabase, ids: string[]): Promise<Map<string, ContactRow>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.getAllAsync<Row>(
    `SELECT ${COLUMNS} FROM contacts WHERE id IN (${unique.map(() => '?').join(', ')})`,
    unique,
  );
  return new Map(rows.map((r) => [r.id, fromRow(r)]));
}
