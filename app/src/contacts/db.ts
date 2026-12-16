import type { SQLiteDatabase, SQLiteOpenOptions } from 'expo-sqlite';
import { Platform } from 'react-native';

import type { DirectoryUnit } from '@/directory/types';

import { contactLocationIds, contactTitle, type Contact, type RemoteContact, type RemoteSharedContact } from './types';

export const DATABASE_NAME = 'tally.db';

// expo-sqlite before 58.0.9 finalizes every open statement before closing a connection,
// including the ones FTS5 owns, which SQLite then frees again: a native crash whenever a
// connection that touched contacts_fts closes (expo/expo#38168). Our own statements are
// always finalized explicitly, so the sweep isn't needed. Module-level so the
// SQLiteProvider options stay referentially stable and don't reopen the database.
export const DATABASE_OPTIONS: SQLiteOpenOptions = { finalizeUnusedStatementsBeforeClosing: false };

// Bump when the schema changes and add a step to `migrate`.
const SCHEMA_VERSION = 8;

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

  if (version === 3) {
    // The offline sync (/api/v1/sync), from SESLogin's directory: the rest of each member's directory record,
    // stored as JSON; which SESLogin units each member belongs to, to list a unit's
    // members; and the unit directory itself. `role` now holds the title worked out from
    // the member's ranks and roles. Forgetting the cursor makes the next sync a full one,
    // which fills the new columns (the server would reject the old cursor anyway) and
    // replaces the old rows as it goes.
    await db.execAsync(`
      ALTER TABLE contacts ADD COLUMN phones TEXT;
      ALTER TABLE contacts ADD COLUMN capability_tags TEXT;
      ALTER TABLE contacts ADD COLUMN assignments TEXT;
      CREATE TABLE contact_locations (
        location_id TEXT NOT NULL,
        contact_id TEXT NOT NULL,
        PRIMARY KEY (location_id, contact_id)
      ) WITHOUT ROWID;
      CREATE INDEX contact_locations_contact ON contact_locations (contact_id);
      CREATE TABLE units (
        id TEXT PRIMARY KEY NOT NULL,
        position INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      DELETE FROM sync_state WHERE key IN ('cursor', 'fullGeneration', 'lastSyncedAt');
    `);
    version = 4;
  }

  if (version === 4) {
    // Contacts added by hand (shared contacts), from the same sync, so they show
    // offline. The cursor is kept: the server sends them on the next sync to any cursor that
    // hasn't had them.
    await db.execAsync(`
      CREATE TABLE shared_contacts (
        id TEXT PRIMARY KEY NOT NULL,
        position INTEGER NOT NULL,
        data TEXT NOT NULL
      );
    `);
    version = 5;
  }

  if (version === 5) {
    // Apps to put back in the tab bar, once: see src/tabs/TabBarContext.tsx. The first tabs
    // used to be chosen before the instance's features were known, which left out Sign in
    // for good. A tab bar without it may be one of those.
    await db.execAsync(`
      CREATE TABLE tab_restore (app TEXT PRIMARY KEY NOT NULL);
      INSERT INTO tab_restore (app)
        SELECT 'signin'
        WHERE EXISTS (SELECT 1 FROM tab_slots) AND NOT EXISTS (SELECT 1 FROM tab_slots WHERE app = 'signin');
    `);
    version = 6;
  }

  if (version === 6) {
    // The offline copy of each unit's records, from the change feed: see src/offline/.
    await db.execAsync(`
      CREATE TABLE offline_records (
        type TEXT NOT NULL,
        id TEXT NOT NULL,
        scope TEXT NOT NULL,
        data TEXT NOT NULL,
        generation INTEGER NOT NULL,
        PRIMARY KEY (type, id)
      ) WITHOUT ROWID;
      CREATE INDEX offline_records_scope ON offline_records (scope, type);
      CREATE TABLE offline_scopes (
        scope TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        types TEXT NOT NULL,
        cursor TEXT,
        generation INTEGER NOT NULL,
        snapshotting INTEGER NOT NULL,
        last_synced_at INTEGER
      );
    `);
    version = 7;
  }

  if (version === 7) {
    // The photos and PDFs that synced records link to, and those downloaded: see
    // src/offline/files.ts. Records already stored haven't had their links noted, so each
    // unit takes a new snapshot; its records stay until that's in.
    await db.execAsync(`
      CREATE TABLE file_refs (
        record_type TEXT NOT NULL,
        record_id TEXT NOT NULL,
        key TEXT NOT NULL,
        kind TEXT NOT NULL,
        bytes INTEGER,
        PRIMARY KEY (record_type, record_id, key)
      ) WITHOUT ROWID;
      CREATE INDEX file_refs_key ON file_refs (key);
      CREATE TRIGGER offline_records_ad AFTER DELETE ON offline_records BEGIN
        DELETE FROM file_refs WHERE record_type = old.type AND record_id = old.id;
      END;
      CREATE TABLE files (
        key TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('stored', 'failed')),
        bytes INTEGER,
        path TEXT,
        error TEXT,
        attempts INTEGER NOT NULL,
        retry_at INTEGER
      );
      CREATE TABLE file_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        pdfs INTEGER NOT NULL,
        photos INTEGER NOT NULL,
        wifi_only INTEGER NOT NULL
      );
      UPDATE offline_scopes SET cursor = NULL, generation = generation + 1;
    `);
    version = 8;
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

const lastWrite = new WeakMap<SQLiteDatabase, Promise<void>>();

// Exclusive transactions stop other async queries interleaving with a sync write, but
// they aren't available on web. One at a time: each has its own connection, and SQLite
// refuses a second writer ("database is locked") rather than have it wait. So `task` must
// not start another.
export function writeTransaction(db: SQLiteDatabase, task: (txn: SQLiteDatabase) => Promise<void>): Promise<void> {
  const write = () =>
    Platform.OS === 'web'
      ? db.withTransactionAsync(() => task(db))
      : db.withExclusiveTransactionAsync((txn) => task(txn));
  const result = (lastWrite.get(db) ?? Promise.resolve()).then(write);
  lastWrite.set(
    db,
    result.catch(() => {}),
  );
  return result;
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function digits(s: string): string {
  return s.replace(/\D/g, '');
}

// Everything a search can match, lowercased: names, units, ranks and roles, capabilities,
// email, member number and phone numbers. Phone numbers are stored as bare digits in both
// local (04…) and international (614…) form so either prefix matches, and names with
// punctuation also get a squashed form ("O’Connor" → "oconnor").
export function buildSearchText(c: Contact): string {
  const parts: string[] = [c.firstName, c.lastName, c.preferredName ?? '', c.unit ?? '', c.email ?? ''];
  for (const name of [c.firstName, c.lastName, c.preferredName ?? '']) {
    const squashed = fold(name).replace(/[^\p{L}\p{N}]/gu, '');
    if (squashed && squashed !== fold(name)) parts.push(squashed);
  }
  for (const u of c.units) {
    parts.push(u.name ?? '', u.code ?? '', ...(u.ranks ?? []), ...(u.roles ?? []), ...(u.positions ?? []));
  }
  for (const t of c.capabilityTags) parts.push(t.name ?? '');
  if (c.memberNumber) parts.push(c.memberNumber);
  const numbers = new Set([c.mobile, ...c.phones.map((p) => p.number)].map((n) => (n ? digits(n) : '')));
  for (const d of numbers) {
    if (!d) continue;
    parts.push(d);
    if (d.startsWith('61')) parts.push('0' + d.slice(2));
    else if (d.startsWith('0')) parts.push('61' + d.slice(1));
  }
  // The same unit or role often appears several times; once is enough.
  return [...new Set(fold(parts.filter(Boolean).join(' ')).split(/\s+/))].join(' ');
}

export function sortKey(c: Contact): string {
  return fold(`${c.preferredName || c.firstName} ${c.lastName} ${c.id}`);
}

const UPSERT_SQL = `
  INSERT INTO contacts (
    id, first_name, last_name, preferred_name, member_number, location_id, unit, role, mobile, email,
    phones, capability_tags, assignments, updated_at, sort_key, search_text, generation
  ) VALUES ($id, $first, $last, $preferred, $number, $location, $unit, $role, $mobile, $email,
    $phones, $tags, $assignments, $updated, $sort, $search, $generation)
  ON CONFLICT (id) DO UPDATE SET
    first_name = excluded.first_name, last_name = excluded.last_name, preferred_name = excluded.preferred_name,
    member_number = excluded.member_number, location_id = excluded.location_id, unit = excluded.unit,
    role = excluded.role, mobile = excluded.mobile, email = excluded.email, phones = excluded.phones,
    capability_tags = excluded.capability_tags, assignments = excluded.assignments,
    updated_at = excluded.updated_at, sort_key = excluded.sort_key, search_text = excluded.search_text,
    generation = excluded.generation`;

// An upsert is the whole record, so missing fields and lists are empty, not unchanged.
function toContact(item: Exclude<RemoteContact, { deleted: true }>): Contact {
  return {
    id: item.id,
    firstName: item.firstName ?? '',
    lastName: item.lastName ?? '',
    preferredName: item.preferredName || null,
    memberNumber: item.memberNumber || null,
    locationId: item.locationId || null,
    unit: item.unit || null,
    mobile: item.mobile || null,
    email: item.email || null,
    phones: item.phones ?? [],
    capabilityTags: item.capabilityTags ?? [],
    units: item.units ?? [],
  };
}

// Stores contacts and links them to their units. Must run inside a transaction.
export async function applyPage(txn: SQLiteDatabase, items: RemoteContact[], generation: number) {
  const upsert = await txn.prepareAsync(UPSERT_SQL);
  const remove = await txn.prepareAsync('DELETE FROM contacts WHERE id = ?');
  const unlink = await txn.prepareAsync('DELETE FROM contact_locations WHERE contact_id = ?');
  const link = await txn.prepareAsync(
    'INSERT OR IGNORE INTO contact_locations (location_id, contact_id) VALUES (?, ?)',
  );
  try {
    for (const item of items) {
      await unlink.executeAsync(item.id);
      if (item.deleted) {
        await remove.executeAsync(item.id);
        continue;
      }
      const c = toContact(item);
      await upsert.executeAsync({
        $id: c.id,
        $first: c.firstName,
        $last: c.lastName,
        $preferred: c.preferredName,
        $number: c.memberNumber,
        $location: c.locationId,
        $unit: c.unit,
        $role: contactTitle(c),
        $mobile: c.mobile,
        $email: c.email,
        $phones: c.phones.length ? JSON.stringify(c.phones) : null,
        $tags: c.capabilityTags.length ? JSON.stringify(c.capabilityTags) : null,
        $assignments: c.units.length ? JSON.stringify(c.units) : null,
        $updated: item.updatedAt ?? 0,
        $sort: sortKey(c),
        $search: buildSearchText(c),
        $generation: generation,
      });
      for (const locationId of contactLocationIds(c)) await link.executeAsync(locationId, c.id);
    }
  } finally {
    await Promise.all([upsert.finalizeAsync(), remove.finalizeAsync(), unlink.finalizeAsync(), link.finalizeAsync()]);
  }
}

// After storing every contact at `generation`, the ones left at an older one are gone.
export async function deleteOlderGenerations(txn: SQLiteDatabase, generation: number) {
  await txn.runAsync(
    'DELETE FROM contact_locations WHERE contact_id IN (SELECT id FROM contacts WHERE generation < ?)',
    generation,
  );
  await txn.runAsync('DELETE FROM contacts WHERE generation < ?', generation);
}

// The complete list of enabled units, in the server's order (by name). A unit missing
// from it has closed. Must run inside a transaction.
export async function replaceUnits(txn: SQLiteDatabase, units: DirectoryUnit[]) {
  await txn.runAsync('DELETE FROM units');
  const insert = await txn.prepareAsync('INSERT OR REPLACE INTO units (id, position, data) VALUES (?, ?, ?)');
  try {
    for (const [i, unit] of units.entries()) await insert.executeAsync(unit.id, i, JSON.stringify(unit));
  } finally {
    await insert.finalizeAsync();
  }
}

export async function readUnits(db: SQLiteDatabase): Promise<DirectoryUnit[]> {
  const rows = await db.getAllAsync<{ data: string }>('SELECT data FROM units ORDER BY position');
  return rows.map((r) => JSON.parse(r.data) as DirectoryUnit);
}

// The member's complete list of shared contacts, statewide and their units', in the
// server's order (by name). A contact missing from it was deleted, or belongs to a unit
// they can no longer use. Must run inside a transaction.
export async function replaceSharedContacts(txn: SQLiteDatabase, contacts: RemoteSharedContact[]) {
  await txn.runAsync('DELETE FROM shared_contacts');
  const insert = await txn.prepareAsync('INSERT OR REPLACE INTO shared_contacts (id, position, data) VALUES (?, ?, ?)');
  try {
    for (const [i, contact] of contacts.entries()) await insert.executeAsync(contact.id, i, JSON.stringify(contact));
  } finally {
    await insert.finalizeAsync();
  }
}

export async function readSharedContacts(db: SQLiteDatabase): Promise<RemoteSharedContact[]> {
  const rows = await db.getAllAsync<{ data: string }>('SELECT data FROM shared_contacts ORDER BY position');
  return rows.map((r) => JSON.parse(r.data) as RemoteSharedContact);
}

// Everything synced: contacts, units, shared contacts and the cursor.
// Must run inside a transaction.
export async function clearContacts(txn: SQLiteDatabase) {
  await txn.execAsync(
    'DELETE FROM contacts; DELETE FROM contact_locations; DELETE FROM units; DELETE FROM shared_contacts; DELETE FROM sync_state;',
  );
}

export async function countContacts(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM contacts');
  return row?.n ?? 0;
}

export async function countUnits(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM units');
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
  phones: string | null;
  capability_tags: string | null;
  assignments: string | null;
  sort_key: string;
};

// `title` is what to show under the name; see `contactTitle`.
export type ContactRow = Contact & { title: string | null; sortKey: string };

function parseList<T>(json: string | null): T[] {
  return json ? (JSON.parse(json) as T[]) : [];
}

function fromRow(r: Row): ContactRow {
  return {
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    preferredName: r.preferred_name,
    memberNumber: r.member_number,
    locationId: r.location_id,
    unit: r.unit,
    title: r.role,
    mobile: r.mobile,
    email: r.email,
    phones: parseList(r.phones),
    capabilityTags: parseList(r.capability_tags),
    units: parseList(r.assignments),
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

const COLUMNS = `id, first_name, last_name, preferred_name, member_number, location_id, unit, role, mobile, email,
  phones, capability_tags, assignments, sort_key`;

// Returns contacts in name order, `limit` at a time. Pass the last row of the previous
// page as `after` to continue (keyset pagination, so it stays fast deep into the list).
// `locationId` narrows it to the members of one unit.
export async function searchContacts(
  db: SQLiteDatabase,
  query: string,
  { limit, after, locationId }: { limit: number; after?: ContactRow; locationId?: string },
): Promise<ContactRow[]> {
  const terms = searchTerms(query);
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (locationId) {
    where.push('id IN (SELECT contact_id FROM contact_locations WHERE location_id = ?)');
    params.push(locationId);
  }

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

export async function countUnitMembers(db: SQLiteDatabase, locationId: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM contact_locations WHERE location_id = ?',
    locationId,
  );
  return row?.n ?? 0;
}

// countUnitMembers for every unit at once, by location id. Units without members are
// missing.
export async function countMembersByUnit(db: SQLiteDatabase): Promise<Map<string, number>> {
  const rows = await db.getAllAsync<{ id: string; n: number }>(
    'SELECT location_id AS id, COUNT(*) AS n FROM contact_locations GROUP BY location_id',
  );
  return new Map(rows.map((r) => [r.id, r.n]));
}
