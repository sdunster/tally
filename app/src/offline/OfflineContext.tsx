import { NetworkStateType, useNetworkState } from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { seedOffline } from '@/mocks/offline';

import { createFetchRecords, createFetchScopes } from './api';
import { fileUri } from './disk';
import { INSTANCE_TYPES, UNIT_TYPES } from './registry';
import { Connection, createOfflineReads, type OfflineReads } from './reads';
import { sqliteStore } from './store';
import { syncAll, type ScopeResult } from './sync';
import { isInstanceScope, type ScopeState } from './types';
import { useFiles, type Files } from './useFiles';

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
  // The scopes that failed in the last sync.
  failed: string[];
  // The scope being synced now.
  current: string | null;
  scopes: ScopeState[];
};

type OfflineContextValue = {
  status: OfflineStatus;
  // Whether the device has a connection. Writes need one.
  online: boolean;
  // Whether what's on screen may be what was stored: there's no connection, or the server
  // didn't answer the last read.
  stale: boolean;
  // Goes up when the connection is back after being without it, so screens read again.
  restored: number;
  // What each app's API reads and writes through. Stays the same object.
  reads: OfflineReads;
  // Bumped whenever the offline copy changes, so readers re-read.
  version: number;
  // The photos and PDFs kept on the phone, and the settings for them.
  files: Files;
  // Starts a sync now, or joins the one running.
  syncNow: () => Promise<void>;
};

const OfflineContext = createContext<OfflineContextValue | null>(null);

const EMPTY: OfflineStatus = { syncing: false, lastSyncedAt: null, error: null, failed: [], current: null, scopes: [] };

function summarise(scopes: ScopeState[], results: ScopeResult[] | null): OfflineStatus {
  const times = scopes.map((s) => s.lastSyncedAt);
  const failed = (results ?? []).filter((r): r is Extract<ScopeResult, { error: string }> => !r.ok && 'error' in r);
  return {
    syncing: false,
    lastSyncedAt: times.length && times.every((t) => t != null) ? Math.min(...(times as number[])) : null,
    error: failed[0]?.error ?? null,
    failed: failed.map((r) => r.scope),
    current: null,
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
  const [connection] = useState(() => new Connection());
  const [unanswered, setUnanswered] = useState(false);
  const [restored, setRestored] = useState(0);

  const request = useMemo(() => createGraphQLRequest(getAccessToken), [getAccessToken]);
  const api = useMemo(
    () => ({ fetchRecords: createFetchRecords(request), fetchScopes: createFetchScopes(request) }),
    [request],
  );
  const { files, clear: clearFiles } = useFiles({
    db,
    request,
    signedIn: authStatus === 'signedIn',
    online,
    onWifi: network.type === NetworkStateType.WIFI || network.type === NetworkStateType.ETHERNET,
    version,
  });

  const syncNow = useCallback(() => {
    // The mock API has no change feed: what's stored stays as `seedOffline` left it.
    if (mockAuth) return Promise.resolve();
    running.current ??= (async () => {
      const controller = new AbortController();
      abort.current = controller;
      lastAttempt.current = Date.now();
      setStatus((s) => ({ ...s, syncing: true, error: null, failed: [] }));
      try {
        const scopes = await api.fetchScopes();
        const results = await syncAll(
          store,
          api.fetchRecords,
          scopes,
          (scope) => (isInstanceScope(scope) ? INSTANCE_TYPES : UNIT_TYPES),
          {
            pageSize: PAGE_SIZE,
            signal: controller.signal,
            onPage: () => setVersion((v) => v + 1),
            onScope: (current) => {
              setStatus((s) => ({ ...s, current }));
              // With those already done, and on a first sync the names of those to come.
              store.scopes().then(
                (scopes) => setStatus((s) => (s.syncing && s.current === current ? { ...s, scopes } : s)),
                () => {},
              );
            },
          },
        );
        const next = summarise(await store.scopes(), results);
        if (!next.error) {
          lastSuccess.current = Date.now();
          if (connection.takeFellBack()) {
            setUnanswered(false);
            setRestored((n) => n + 1);
          }
        }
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
  }, [api, store, connection]);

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
        // Whatever happens to the files, the records go.
        await clearFiles().catch(() => {});
        await store.clear();
        lastSuccess.current = null;
        lastAttempt.current = 0;
        if (!cancelled) {
          setStatus(EMPTY);
          setVersion((v) => v + 1);
        }
        return;
      }
      if (mockAuth) {
        await seedOffline(db);
        if (cancelled) return;
        setVersion((v) => v + 1);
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
  }, [authStatus, db, store, syncIfStale, clearFiles]);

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

  const [wasOnline, setWasOnline] = useState(online);
  if (wasOnline !== online) {
    setWasOnline(online);
    if (online) setRestored((n) => n + 1);
  }
  useLayoutEffect(() => {
    connection.setOnline(online);
  }, [connection, online]);

  const reads = useMemo(
    () =>
      createOfflineReads({
        db,
        store,
        connection,
        onAnswer: (from) => setUnanswered(from === 'stored'),
        onChange: () => setVersion((v) => v + 1),
        fileUri,
      }),
    [db, store, connection],
  );

  const value = useMemo(
    () => ({
      status,
      online,
      stale: !online || unanswered,
      restored,
      reads,
      version,
      files,
      syncNow,
    }),
    [status, online, unanswered, restored, reads, version, files, syncNow],
  );
  return <OfflineContext value={value}>{children}</OfflineContext>;
}

export function useOffline() {
  const ctx = use(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used inside <OfflineProvider>');
  return ctx;
}
