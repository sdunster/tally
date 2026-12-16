import type { SQLiteDatabase } from 'expo-sqlite';

import { GraphQLRequestError } from '@/api/graphql';
import type { Document } from '@/documents/types';
import type { LinkedDocument } from '@/linkeddocuments/types';
import type { Asset } from '@/uploads/types';

import { pdfKey, photoKey, storedFile, storedPhotos } from './files';
import { readRecord, readRecords, type OfflineStore } from './store';
import type { Scope, SyncType } from './types';

// How long a read waits for the server before showing what's stored instead, for a
// connection too weak to be much use.
const SLOW_MS = 5000;

// There's no connection, and what was asked for needs one.
export class OfflineError extends Error {}

// Whether the server couldn't be reached or couldn't answer, rather than refusing.
export function isConnectionError(e: unknown): boolean {
  if (e instanceof GraphQLRequestError) return e.status != null && e.status >= 500;
  return true;
}

// What reads need to know about the connection, kept outside React so they always see the
// latest.
export class Connection {
  private online = true;
  private fellBack = false;

  isOnline() {
    return this.online;
  }
  setOnline(online: boolean) {
    this.online = online;
  }
  noteFallback() {
    this.fellBack = true;
  }
  // Whether a read was answered from what's stored since this was last asked.
  takeFellBack(): boolean {
    const was = this.fellBack;
    this.fellBack = false;
    return was;
  }
}

// What each app's API reads and writes through, so it works offline: see
// `useOfflineReads`.
export type OfflineReads = {
  // Asks the server; without a connection, or when it can't answer (or is slow to), gives
  // what's stored. `stored` resolves to undefined when the offline copy can't say.
  read<T>(server: () => Promise<T>, stored: () => Promise<T | undefined>): Promise<T>;
  // A read or a change only the server can do.
  needsServer<T>(server: () => Promise<T>): Promise<T>;
  // A unit's stored records of one type, or undefined if the unit hasn't synced yet.
  list<T>(type: SyncType, scope: Scope): Promise<T[] | undefined>;
  one<T>(type: SyncType, id: string): Promise<T | undefined>;
  // Where a PDF document's file is on the phone, if it's been downloaded.
  pdf(document: { id: string; version: number }): Promise<string | undefined>;
  // Where each downloaded photo is on the phone, by `photoKey`.
  photos(): Promise<Map<string, string>>;
  // Makes a change on the server, then stores the record it returns.
  save<T extends { id: string; locationId: string | null }>(type: SyncType, server: () => Promise<T>): Promise<T>;
  // Deletes a record on the server, then from what's stored.
  remove(type: SyncType, id: string, server: () => Promise<void>): Promise<void>;
};

export function createOfflineReads({
  db,
  store,
  connection,
  onAnswer,
  onChange,
  fileUri,
  slowMs = SLOW_MS,
}: {
  db: SQLiteDatabase;
  store: OfflineStore;
  connection: Connection;
  // Called after each read with where it came from.
  onAnswer: (from: 'server' | 'stored') => void;
  // Called after the stored records change.
  onChange: () => void;
  // Where a downloaded file is, from its name.
  fileUri: (name: string) => string;
  slowMs?: number;
}): OfflineReads {
  const needsServer = async <T>(server: () => Promise<T>): Promise<T> => {
    if (!connection.isOnline()) throw new OfflineError('You’re offline. This needs a connection.');
    return server();
  };
  // A change that's been made on the server: if it can't be stored, the next sync will do it.
  const applied = async (change: () => Promise<void>) => {
    try {
      await change();
      onChange();
    } catch {}
  };

  return {
    async read(server, stored) {
      const fallback = async () => {
        const found = await stored().catch(() => undefined);
        if (found !== undefined) {
          connection.noteFallback();
          onAnswer('stored');
        }
        return found;
      };
      if (!connection.isOnline()) {
        const found = await fallback();
        if (found !== undefined) return found;
        throw new OfflineError('You’re offline, and this isn’t saved on your phone.');
      }

      const answer = server();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const slow = new Promise<'slow'>((resolve) => {
        timer = setTimeout(() => resolve('slow'), slowMs);
      });
      try {
        const first = await Promise.race([answer.then((value) => ({ value })), slow]);
        if (first === 'slow') {
          const found = await fallback();
          if (found !== undefined) {
            answer.catch(() => {});
            return found;
          }
        }
        const value = await answer;
        onAnswer('server');
        return value;
      } catch (e) {
        if (isConnectionError(e)) {
          const found = await fallback();
          if (found !== undefined) return found;
        }
        throw e;
      } finally {
        clearTimeout(timer);
      }
    },

    needsServer,

    async list<T>(type: SyncType, scope: Scope) {
      const state = await store.scope(scope);
      return state?.lastSyncedAt == null ? undefined : readRecords<T>(db, type, scope);
    },

    async one<T>(type: SyncType, id: string) {
      return (await readRecord<T>(db, type, id)) ?? undefined;
    },

    async pdf(document) {
      const name = await storedFile(db, pdfKey(document));
      return name == null ? undefined : fileUri(name);
    },

    async photos() {
      const names = await storedPhotos(db);
      return new Map([...names].map(([key, name]) => [key, fileUri(name)]));
    },

    async save(type, server) {
      const saved = await needsServer(server);
      const scope = saved.locationId;
      if (scope) await applied(() => store.putRecord(scope, { type, id: saved.id, data: saved }));
      return saved;
    },

    async remove(type, id, server) {
      await needsServer(server);
      await applied(() => store.removeRecord({ type, id }));
    },
  };
}

// By name as the API sorts them: ignoring case, then by ID.
export function byName<T extends { id: string }>(name: (item: T) => string): (a: T, b: T) => number {
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return (a, b) => compare(name(a).toLowerCase(), name(b).toLowerCase()) || compare(a.id, b.id);
}

// Records with their linked documents' current titles. A record is stored with the titles
// as they were when it last changed, and renaming or deleting a document doesn't change it.
export async function withLinkedDocuments<
  T extends { locationId: string; documentIds: string[]; documents: LinkedDocument[] },
>(reads: OfflineReads, records: T[]): Promise<T[]> {
  const scopes = [...new Set(records.filter((r) => r.documentIds.length).map((r) => r.locationId))];
  const found = new Map<string, LinkedDocument>();
  const known = new Set<string>();
  for (const scope of scopes) {
    const documents = await reads.list<Document>('DOCUMENT', scope);
    if (!documents) continue;
    known.add(scope);
    for (const { id, title, kind } of documents) found.set(id, { id, title, kind });
  }
  return records.map((r) =>
    known.has(r.locationId)
      ? { ...r, documents: r.documentIds.flatMap((id) => (found.has(id) ? [found.get(id)!] : [])) }
      : r,
  );
}

// Records with their photos' links pointing at the copies on the phone, where they've been
// downloaded. There's one size of each, so it stands in for the thumbnail too.
export async function withStoredPhotos<T extends { photos?: Asset[] }>(
  reads: OfflineReads,
  records: T[],
): Promise<T[]> {
  if (!records.some((r) => r.photos?.length)) return records;
  const stored = await reads.photos();
  const local = (asset: Asset): Asset => {
    const uri = stored.get(photoKey(asset.id));
    return uri ? { ...asset, thumbUrl: uri, displayUrl: uri, fullUrl: null } : asset;
  };
  return records.map((r) => (r.photos?.length ? { ...r, photos: r.photos.map(local) } : r));
}
