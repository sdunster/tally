import type { OfflineStore } from './store';
import {
  CursorExpiredError,
  ScopeForbiddenError,
  type FetchRecords,
  type ScopeInfo,
  type ScopeState,
  type SyncType,
} from './types';
import { typesKey } from './registry';

export type SyncOptions = {
  pageSize: number;
  signal?: AbortSignal;
  onPage?: (scope: string) => void;
  // Called as each scope's turn comes.
  onScope?: (scope: string) => void;
};

// How one scope's sync ended.
export type ScopeResult =
  | { scope: string; ok: true }
  | { scope: string; ok: false; error: string }
  | { scope: string; ok: false; dropped: true };

function newState({ scope, name }: ScopeInfo, types: string): ScopeState {
  return { scope, name, types, cursor: null, generation: 0, snapshotting: false, lastSyncedAt: null };
}

// Starts a snapshot from the beginning. Records written by one it abandons are at the next
// generation already, so this one has to write the generation after, or those the server has
// since deleted would be kept when it finishes.
function startSnapshot(state: ScopeState): ScopeState {
  const generation = state.snapshotting ? state.generation + 1 : state.generation;
  return { ...state, cursor: null, generation, snapshotting: true };
}

// Brings one scope's records up to date, a page at a time. Each page is written with its
// cursor in one transaction, so an interrupted sync resumes where it stopped.
//
// Without a cursor it takes a snapshot: its pages write the next generation, and once its
// last page is in, the scope's records still at an older generation are dropped, as the
// server no longer has them. A cursor the server refuses starts a new snapshot, once. A
// unit the user is no longer in has its records dropped.
export async function syncScope(
  store: OfflineStore,
  fetch: FetchRecords,
  info: ScopeInfo,
  types: SyncType[],
  { pageSize, signal, onPage }: SyncOptions,
): Promise<ScopeResult> {
  const key = typesKey(types);
  const sorted = key ? (key.split(',') as SyncType[]) : [];
  const stored = await store.scope(info.scope);
  let state: ScopeState = stored ?? newState(info, key);
  state = { ...state, name: info.name };
  // A cursor for other types can't be used: the server would refuse it.
  if (state.types !== key) state = { ...startSnapshot(state), types: key };
  else if (state.cursor == null && !state.snapshotting) state = startSnapshot(state);
  let restarted = false;

  for (;;) {
    let page;
    try {
      page = await fetch({ scope: info.scope, types: sorted, cursor: state.cursor, limit: pageSize, signal });
    } catch (e) {
      if (signal?.aborted) throw new Error('Sync cancelled');
      if (e instanceof CursorExpiredError && !restarted) {
        restarted = true;
        state = startSnapshot(state);
        continue;
      }
      if (e instanceof ScopeForbiddenError) {
        await store.dropScope(info.scope);
        return { scope: info.scope, ok: false, dropped: true };
      }
      throw e;
    }
    // Signing out clears the store; don't write a late page back into it.
    if (signal?.aborted) throw new Error('Sync cancelled');
    if (page.hasMore && page.nextCursor === state.cursor) throw new Error('Sync made no progress');

    const writing = state.snapshotting ? state.generation + 1 : state.generation;
    const done = page.snapshotComplete && state.snapshotting;
    const next: ScopeState = {
      ...state,
      cursor: page.nextCursor,
      generation: done ? writing : state.generation,
      snapshotting: state.snapshotting && !done,
      lastSyncedAt: page.hasMore ? state.lastSyncedAt : Date.now(),
    };
    await store.writePage({
      scope: info.scope,
      upserts: page.records,
      removed: page.removed,
      generation: writing,
      dropOlderThan: done ? writing : undefined,
      state: next,
    });
    state = next;
    onPage?.(info.scope);
    if (!page.hasMore) return { scope: info.scope, ok: true };
  }
}

// Syncs every scope in `scopes` with the types `typesFor` gives it, one after another, and
// drops the stored scopes that aren't listed (units the user left). A scope that fails
// doesn't stop the others.
export async function syncAll(
  store: OfflineStore,
  fetch: FetchRecords,
  scopes: ScopeInfo[],
  typesFor: (scope: string) => SyncType[],
  options: SyncOptions,
): Promise<ScopeResult[]> {
  const keep = new Set(scopes.map((s) => s.scope));
  const stored = await store.scopes();
  // Note the new ones first, so the store knows its copy isn't complete until they're in.
  const known = new Set(stored.map((s) => s.scope));
  for (const info of scopes) {
    if (!known.has(info.scope)) await store.putState(newState(info, typesKey(typesFor(info.scope))));
  }
  for (const { scope } of stored) {
    if (!keep.has(scope)) await store.dropScope(scope);
  }
  const results: ScopeResult[] = [];
  for (const info of scopes) {
    if (options.signal?.aborted) throw new Error('Sync cancelled');
    options.onScope?.(info.scope);
    try {
      results.push(await syncScope(store, fetch, info, typesFor(info.scope), options));
    } catch (e) {
      if (options.signal?.aborted) throw e;
      results.push({ scope: info.scope, ok: false, error: e instanceof Error ? e.message : 'Sync failed' });
    }
  }
  return results;
}
