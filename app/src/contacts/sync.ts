import type { SQLiteDatabase } from 'expo-sqlite';

import { CursorExpiredError, type FetchPage } from './api';
import {
  applyPage,
  deleteOlderGenerations,
  getState,
  replaceSharedContacts,
  replaceUnits,
  setState,
  writeTransaction,
} from './db';

export type SyncProgress = { received: number; total?: number };

// Pulls changes to contacts and units from the server into the local database, one page
// per transaction so an interrupted sync resumes where it stopped.
//
// Each row carries the "generation" of the full sync that last wrote it. A full sync (no
// cursor yet, or the server expired ours) writes generation N+1 and, once its last page
// is in, deletes every row still at N or below: those weren't on the server any more.
// Incremental syncs keep the current generation and apply tombstones directly.
//
// Units and shared contacts come whole: a page that has them carries the complete list,
// which replaces the stored one. A full sync's first page always has them; otherwise they
// come only when the list changed.
export async function syncContacts(
  db: SQLiteDatabase,
  fetchPage: FetchPage,
  { pageSize, signal, onPage }: { pageSize: number; signal?: AbortSignal; onPage?: (progress: SyncProgress) => void },
): Promise<void> {
  let cursor = await getState(db, 'cursor');
  let generation = Number((await getState(db, 'generation')) ?? 0);
  const storedFull = await getState(db, 'fullGeneration');
  let fullGeneration = storedFull != null ? Number(storedFull) : cursor == null ? generation + 1 : null;
  let restarted = false;
  // Counted across pages, so a sync resumed after an interruption reports all it received.
  let received = Number((await getState(db, 'received')) ?? 0);
  // The server sends `total` on a full sync's first page only.
  let total: number | undefined;

  for (;;) {
    let page;
    try {
      page = await fetchPage({ cursor, limit: pageSize, signal });
    } catch (e) {
      if (e instanceof CursorExpiredError && !restarted) {
        restarted = true;
        cursor = null;
        fullGeneration = generation + 1;
        received = 0;
        total = undefined;
        continue;
      }
      throw e;
    }
    // Signing out clears the database; don't write a late page back into it.
    if (signal?.aborted) throw new Error('Sync cancelled');
    if (page.hasMore && page.nextCursor === cursor) throw new Error('Sync made no progress');

    const finished = !page.hasMore;
    const writeGeneration = fullGeneration ?? generation;
    const nextGeneration = finished && fullGeneration != null ? fullGeneration : generation;
    const nextFull = finished ? null : fullGeneration;
    const nextReceived = received + page.contacts.length;

    await writeTransaction(db, async (txn) => {
      await applyPage(txn, page.contacts, writeGeneration);
      if (page.units) await replaceUnits(txn, page.units);
      if (page.sharedContacts) await replaceSharedContacts(txn, page.sharedContacts);
      if (finished && fullGeneration != null) await deleteOlderGenerations(txn, fullGeneration);
      await setState(txn, {
        cursor: page.nextCursor,
        generation: nextGeneration,
        fullGeneration: nextFull,
        ...(finished
          ? {
              received: null,
              lastSyncedAt: Date.now(),
              lastSyncReceived: nextReceived,
              lastSyncFull: fullGeneration != null ? 1 : 0,
            }
          : { received: nextReceived }),
      });
    });

    cursor = page.nextCursor;
    generation = nextGeneration;
    fullGeneration = nextFull;
    received = nextReceived;
    total = page.total ?? total;
    onPage?.({ received, total });
    if (finished) return;
  }
}

export type LastSync = {
  at: number;
  // Contacts and tombstones received, all of them for a full sync.
  received: number;
  full: boolean;
};

export async function readLastSync(db: SQLiteDatabase): Promise<LastSync | null> {
  const [at, received, full] = await Promise.all([
    getState(db, 'lastSyncedAt'),
    getState(db, 'lastSyncReceived'),
    getState(db, 'lastSyncFull'),
  ]);
  return at ? { at: Number(at), received: Number(received ?? 0), full: full === '1' } : null;
}
