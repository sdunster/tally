import type { SQLiteDatabase } from 'expo-sqlite';

import { writeTransaction } from '@/contacts/db';

import type { StoredRecord, SyncType } from './types';

// The files that synced records link to, and which of them are on the phone: the photos on
// equipment and map pins, and PDF documents. See ./downloads for fetching them.

export type FileKind = 'photo' | 'pdf';

// A record's link to a file. `bytes` is null for a photo: the API only knows the original's
// size, not that of the image it serves.
export type FileRef = { key: string; kind: FileKind; bytes: number | null };

// An asset never changes, so neither does its photo.
export function photoKey(assetId: string): string {
  return `photo:${assetId}:display`;
}

// Any change to a document makes a new version, with or without a new file.
export function pdfKey(document: { id: string; version: number }): string {
  return `pdf:${document.id}:${document.version}`;
}

// The types whose records can link files.
const LINKING: SyncType[] = ['EQUIPMENT', 'MAP_PIN', 'DOCUMENT'];

export function refsOf({ type, data }: StoredRecord): FileRef[] {
  if (type === 'EQUIPMENT' || type === 'MAP_PIN') {
    const { photos } = data as { photos?: { id: string; ready: boolean }[] };
    return (photos ?? []).filter((p) => p.ready).map((p) => ({ key: photoKey(p.id), kind: 'photo', bytes: null }));
  }
  if (type === 'DOCUMENT') {
    const document = data as { id: string; version: number; file?: { byteSize: number } | null };
    return document.file ? [{ key: pdfKey(document), kind: 'pdf', bytes: document.file.byteSize }] : [];
  }
  return [];
}

// Replaces a record's links with those it has now. Must run in the transaction that stores
// the record. Deleting a record deletes its links by itself (a trigger, in `migrate`).
export async function writeRefs(txn: SQLiteDatabase, record: StoredRecord) {
  if (!LINKING.includes(record.type)) return;
  await txn.runAsync('DELETE FROM file_refs WHERE record_type = ? AND record_id = ?', [record.type, record.id]);
  for (const ref of refsOf(record)) {
    await txn.runAsync(
      'INSERT OR IGNORE INTO file_refs (record_type, record_id, key, kind, bytes) VALUES (?, ?, ?, ?, ?)',
      [record.type, record.id, ref.key, ref.kind, ref.bytes],
    );
  }
}

export type FileSettings = { pdfs: boolean; photos: boolean; wifiOnly: boolean };

export const DEFAULT_SETTINGS: FileSettings = { pdfs: false, photos: false, wifiOnly: true };

export async function readSettings(db: SQLiteDatabase): Promise<FileSettings> {
  const row = await db.getFirstAsync<{ pdfs: number; photos: number; wifi_only: number }>(
    'SELECT pdfs, photos, wifi_only FROM file_settings',
  );
  return row ? { pdfs: row.pdfs === 1, photos: row.photos === 1, wifiOnly: row.wifi_only === 1 } : DEFAULT_SETTINGS;
}

export async function writeSettings(db: SQLiteDatabase, s: FileSettings) {
  await writeTransaction(db, async (txn) => {
    await txn.runAsync('INSERT OR REPLACE INTO file_settings (id, pdfs, photos, wifi_only) VALUES (1, ?, ?, ?)', [
      s.pdfs ? 1 : 0,
      s.photos ? 1 : 0,
      s.wifiOnly ? 1 : 0,
    ]);
  });
}

// A file to download, and one of the records that link to it, which says where it is.
export type WantedFile = { key: string; kind: FileKind; type: SyncType; recordId: string };

// The files not on the phone yet, photos first as they're small. One that failed is left
// out until it's due another try.
export async function wantedFiles(db: SQLiteDatabase, kinds: FileKind[], now: number): Promise<WantedFile[]> {
  if (!kinds.length) return [];
  return db.getAllAsync<WantedFile>(
    `SELECT r.key, r.kind, r.record_type AS type, MIN(r.record_id) AS recordId
     FROM file_refs r LEFT JOIN files f ON f.key = r.key
     WHERE r.kind IN (${kinds.map(() => '?').join(', ')})
       AND (f.key IS NULL OR (f.state = 'failed' AND f.retry_at <= ?))
     GROUP BY r.key ORDER BY r.kind = 'pdf', r.key`,
    [...kinds, now],
  );
}

export async function markStored(db: SQLiteDatabase, file: WantedFile, path: string, bytes: number) {
  await writeTransaction(db, async (txn) => {
    await txn.runAsync(
      `INSERT OR REPLACE INTO files (key, kind, state, bytes, path, error, attempts, retry_at)
       VALUES (?, ?, 'stored', ?, ?, NULL, 0, NULL)`,
      [file.key, file.kind, bytes, path],
    );
  });
}

const RETRY_FIRST_MS = 60 * 1000;
const RETRY_MOST_MS = 6 * 60 * 60 * 1000;

// Waits twice as long after each failure: a minute, then two, up to six hours.
export async function markFailed(db: SQLiteDatabase, file: WantedFile, error: string, now: number) {
  await writeTransaction(db, async (txn) => {
    const before = await txn.getFirstAsync<{ attempts: number }>('SELECT attempts FROM files WHERE key = ?', [
      file.key,
    ]);
    const attempts = (before?.attempts ?? 0) + 1;
    const wait = Math.min(RETRY_FIRST_MS * 2 ** (attempts - 1), RETRY_MOST_MS);
    await txn.runAsync(
      `INSERT OR REPLACE INTO files (key, kind, state, bytes, path, error, attempts, retry_at)
       VALUES (?, ?, 'failed', NULL, NULL, ?, ?, ?)`,
      [file.key, file.kind, error, attempts, now + wait],
    );
  });
}

type FileRow = { key: string; path: string | null; linked: number };

// Forgets the files no record links to any more, and those whose file has gone missing.
// Returns the names of the ones still wanted; whatever else is on disk can be deleted.
export async function dropUnusedFiles(db: SQLiteDatabase, onDisk: Set<string>): Promise<Set<string>> {
  const rows = await db.getAllAsync<FileRow>(
    'SELECT key, path, EXISTS (SELECT 1 FROM file_refs r WHERE r.key = files.key) AS linked FROM files',
  );
  const gone = rows.filter((r) => !r.linked || (r.path != null && !onDisk.has(r.path)));
  if (gone.length) {
    await writeTransaction(db, async (txn) => {
      for (const { key } of gone) await txn.runAsync('DELETE FROM files WHERE key = ?', [key]);
    });
  }
  const dropped = new Set(gone);
  return new Set(rows.flatMap((r) => (r.path != null && !dropped.has(r) ? [r.path] : [])));
}

// Forgets every downloaded file, but not what links to them.
export async function forgetFiles(db: SQLiteDatabase) {
  await writeTransaction(db, async (txn) => {
    await txn.runAsync('DELETE FROM files');
  });
}

// On signing out, the settings too: the next person to sign in chooses for themselves. The
// links go with their records.
export async function clearFiles(txn: SQLiteDatabase) {
  await txn.runAsync('DELETE FROM files');
  await txn.runAsync('DELETE FROM file_settings');
}

// The stored file's name, if it's on the phone.
export async function storedFile(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ path: string }>("SELECT path FROM files WHERE key = ? AND state = 'stored'", [
    key,
  ]);
  return row?.path ?? null;
}

// Every stored photo's file name, by its key.
export async function storedPhotos(db: SQLiteDatabase): Promise<Map<string, string>> {
  const rows = await db.getAllAsync<{ key: string; path: string }>(
    "SELECT key, path FROM files WHERE kind = 'photo' AND state = 'stored'",
  );
  return new Map(rows.map((r) => [r.key, r.path]));
}

// How many files of one kind the synced records link to, and how many are on the phone.
// `bytes` is what they'd all take, where that's known.
export type KindTotals = { files: number; bytes: number; stored: number; failed: number };

export type FileTotals = Record<FileKind, KindTotals> & { usedBytes: number };

const NONE: KindTotals = { files: 0, bytes: 0, stored: 0, failed: 0 };
export const NO_FILES: FileTotals = { photo: NONE, pdf: NONE, usedBytes: 0 };

export async function fileTotals(db: SQLiteDatabase): Promise<FileTotals> {
  const rows = await db.getAllAsync<KindTotals & { kind: FileKind }>(
    `SELECT w.kind, COUNT(*) AS files, COALESCE(SUM(w.bytes), 0) AS bytes,
       COALESCE(SUM(f.state = 'stored'), 0) AS stored, COALESCE(SUM(f.state = 'failed'), 0) AS failed
     FROM (SELECT key, kind, MAX(bytes) AS bytes FROM file_refs GROUP BY key) w LEFT JOIN files f ON f.key = w.key
     GROUP BY w.kind`,
  );
  const used = await db.getFirstAsync<{ bytes: number }>('SELECT COALESCE(SUM(bytes), 0) AS bytes FROM files');
  const totals: FileTotals = { ...NO_FILES, usedBytes: used?.bytes ?? 0 };
  for (const { kind, files, bytes, stored, failed } of rows) totals[kind] = { files, bytes, stored, failed };
  return totals;
}
