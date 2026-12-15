import { useNetworkState } from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';

import { createFetchRecords, createFetchScopes } from './api';
import { INSTANCE_TYPES, UNIT_TYPES } from './registry';
import { readRecord, readRecords, sqliteStore } from './store';
import { syncAll, type ScopeResult } from './sync';
import { isInstanceScope, type Scope, type ScopeState, type SyncType } from './types';

// Sync again on returning to the app once this long has passed.
const SYNC_INTERVAL_MS = 5 * 60 * 1000;
// Don't retry automatically more often than this after a failure.
const RETRY_AFTER_ERROR_MS = 60 * 1000;
// Launch is busy with the requests the first screen needs; the first sync waits.
const LAUNCH_DELAY_MS = 15 * 1000;
const PAGE_SIZE = 500;

export type OfflineStatus = {
  syncing: boolean;
  // When every scope last finished syncing; null until one has.
  lastSyncedAt: number | null;
  // The first failure of the last sync, if any.
  error: string | null;
  scopes: ScopeState[];
};

type OfflineContextValue = {
  status: OfflineStatus;
  // Whether the device has a connection. Writes need one.
  online: boolean;
  // Bumped whenever the offline copy changes, so readers re-read.
  version: number;
  // Starts a sync now, or joins the one running.
  syncNow: () => Promise<void>;
  // Stores a record a mutation returned, so it shows before the next sync.
  putRecord: (type: SyncType, scope: Scope, data: { id: string }) => Promise<void>;
  // Drops a record the user just deleted.
  removeRecord: (type: SyncType, id: string) => Promise<void>;
};

const OfflineContext = createContext<OfflineContextValue | null>(null);

const EMPTY: OfflineStatus = { syncing: false, lastSyncedAt: null, error: null, scopes: [] };

function summarise(scopes: ScopeState[], results: ScopeResult[] | null): OfflineStatus {
  const times = scopes.map((s) => s.lastSyncedAt);
  const failed = results?.find((r): r is Extract<ScopeResult, { error: string }> => !r.ok && 'error' in r);
  return {
    syncing: false,
    lastSyncedAt: times.length && times.every((t) => t != null) ? Math.min(...(times as number[])) : null,
    error: failed?.error ?? null,
    scopes,
  };
}

// Keeps the read-only offline copy of the user's units up to date: on launch, on returning
// to the app, on reconnecting, and on request. See plans/offline-sync.md.
export function OfflineProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const store = useMemo(() => sqliteStore(db), [db]);
  const { status: authStatus, getAccessToken } = useAuth();
  const network = useNetworkState();
  const online = network.isConnected !== false && network.isInternetReachable !== false;
  const [status, setStatus] = useState<OfflineStatus>(EMPTY);
  const [version, setVersion] = useState(0);
  const running = useRef<Promise<void> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const lastAttempt = useRef(0);
  const lastSuccess = useRef<number | null>(null);
  const notBefore = useRef(0);

  const api = useMemo(() => {
    const request = createGraphQLRequest(getAccessToken);
    return { fetchRecords: createFetchRecords(request), fetchScopes: createFetchScopes(request) };
  }, [getAccessToken]);

  const syncNow = useCallback(() => {
    // The mock API has no change feed: what's stored stays as it is.
    if (mockAuth) return Promise.resolve();
    running.current ??= (async () => {
      const controller = new AbortController();
      abort.current = controller;
      lastAttempt.current = Date.now();
      setStatus((s) => ({ ...s, syncing: true, error: null }));
      try {
        const scopes = await api.fetchScopes();
        const results = await syncAll(
          store,
          api.fetchRecords,
          scopes,
          (scope) => (isInstanceScope(scope) ? INSTANCE_TYPES : UNIT_TYPES),
          { pageSize: PAGE_SIZE, signal: controller.signal, onPage: () => setVersion((v) => v + 1) },
        );
        const next = summarise(await store.scopes(), results);
        if (!next.error) lastSuccess.current = Date.now();
        setStatus(next);
        setVersion((v) => v + 1);
      } catch (e) {
        if (controller.signal.aborted) return;
        const scopes = await store.scopes().catch(() => []);
        setStatus({ ...summarise(scopes, null), error: e instanceof Error ? e.message : 'Sync failed' });
      } finally {
        if (abort.current === controller) abort.current = null;
        running.current = null;
      }
    })();
    return running.current;
  }, [api, store]);

  const syncIfStale = useCallback(() => {
    const now = Date.now();
    if (authStatus !== 'signedIn' || now < notBefore.current || running.current) return;
    if (now - lastAttempt.current < RETRY_AFTER_ERROR_MS) return;
    if (lastSuccess.current != null && now - lastSuccess.current < SYNC_INTERVAL_MS) return;
    void syncNow();
  }, [authStatus, syncNow]);

  // Show what's stored, then sync shortly after launch. Signing out deletes the copy.
  useEffect(() => {
    if (authStatus === 'loading') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      if (authStatus === 'signedOut') {
        abort.current?.abort();
        await running.current?.catch(() => {});
        await store.clear();
        lastSuccess.current = null;
        lastAttempt.current = 0;
        if (!cancelled) {
          setStatus(EMPTY);
          setVersion((v) => v + 1);
        }
        return;
      }
      notBefore.current = Date.now() + LAUNCH_DELAY_MS;
      const scopes = await store.scopes();
      if (cancelled) return;
      const stored = summarise(scopes, null);
      lastSuccess.current = stored.lastSyncedAt;
      setStatus(stored);
      timer = setTimeout(syncIfStale, LAUNCH_DELAY_MS);
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authStatus, store, syncIfStale]);

  // While signed in, check again on returning to the foreground and every so often.
  useEffect(() => {
    if (authStatus !== 'signedIn') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncIfStale();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') syncIfStale();
    }, 60 * 1000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [authStatus, syncIfStale]);

  // Back online after a failure: try again rather than wait for the retry delay.
  useEffect(() => {
    if (!online) return;
    lastAttempt.current = 0;
    syncIfStale();
  }, [online, syncIfStale]);

  // The mock API's records live in memory; storing one here would rebuild Contacts without
  // the mock members.
  const putRecord = useCallback(
    async (type: SyncType, scope: Scope, data: { id: string }) => {
      if (mockAuth) return;
      await store.putRecord(scope, { type, id: data.id, data });
      setVersion((v) => v + 1);
    },
    [store],
  );

  const removeRecord = useCallback(
    async (type: SyncType, id: string) => {
      if (mockAuth) return;
      await store.removeRecord({ type, id });
      setVersion((v) => v + 1);
    },
    [store],
  );

  const value = useMemo(
    () => ({ status, online, version, syncNow, putRecord, removeRecord }),
    [status, online, version, syncNow, putRecord, removeRecord],
  );
  return <OfflineContext value={value}>{children}</OfflineContext>;
}

export function useOffline() {
  const ctx = use(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used inside <OfflineProvider>');
  return ctx;
}

// A scope's records of one type from the offline copy (every scope's when `scope` is
// null), re-read whenever a sync writes. Null until first read.
export function useOfflineRecords<T>(type: SyncType, scope: Scope | null): T[] | null {
  const db = useSQLiteContext();
  const { version } = useOffline();
  const [records, setRecords] = useState<T[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    readRecords<T>(db, type, scope).then(
      (r) => {
        if (!cancelled) setRecords(r);
      },
      () => {
        if (!cancelled) setRecords([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [db, type, scope, version]);
  return records;
}

// One record from the offline copy; undefined until read, null when it isn't there.
export function useOfflineRecord<T>(type: SyncType, id: string | null): T | null | undefined {
  const db = useSQLiteContext();
  const { version } = useOffline();
  const [record, setRecord] = useState<T | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    (id == null ? Promise.resolve(null) : readRecord<T>(db, type, id)).then(
      (r) => {
        if (!cancelled) setRecord(r);
      },
      () => {
        if (!cancelled) setRecord(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [db, type, id, version]);
  return record;
}
