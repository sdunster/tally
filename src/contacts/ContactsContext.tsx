import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockFetchPage } from '@/mocks/contacts';

import { createFetchPage } from './api';
import { SYNC_INTERVAL_MS, SYNC_PAGE_SIZE } from './config';
import { clearContacts, countContacts } from './db';
import { lastSyncedAt as readLastSyncedAt, syncContacts, type SyncProgress } from './sync';

export type ContactsSyncStatus = {
  syncing: boolean;
  progress: SyncProgress | null;
  lastSyncedAt: number | null;
  error: string | null;
  count: number;
};

type ContactsContextValue = {
  status: ContactsSyncStatus;
  // Bumped whenever synced data is committed, so queries know to re-run.
  version: number;
  // Starts a sync now, or joins the one already running.
  syncNow: () => Promise<void>;
};

const ContactsContext = createContext<ContactsContextValue | null>(null);

// Don't retry automatically more often than this after a failure (e.g. while offline).
const RETRY_AFTER_ERROR_MS = 60 * 1000;

export function ContactsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { status: authStatus, getAccessToken } = useAuth();
  const [status, setStatus] = useState<ContactsSyncStatus>({
    syncing: false,
    progress: null,
    lastSyncedAt: null,
    error: null,
    count: 0,
  });
  const [version, setVersion] = useState(0);
  const running = useRef<Promise<void> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const lastAttempt = useRef(0);
  const lastSuccess = useRef<number | null>(null);

  const fetchPage = useMemo(() => (mockAuth ? mockFetchPage : createFetchPage(getAccessToken)), [getAccessToken]);

  const syncNow = useCallback(() => {
    running.current ??= (async () => {
      const controller = new AbortController();
      abort.current = controller;
      lastAttempt.current = Date.now();
      setStatus((s) => ({ ...s, syncing: true, progress: null, error: null }));
      try {
        await syncContacts(db, fetchPage, {
          pageSize: SYNC_PAGE_SIZE,
          signal: controller.signal,
          onPage: (progress) => {
            setStatus((s) => ({ ...s, progress }));
            setVersion((v) => v + 1);
          },
        });
        const [count, at] = await Promise.all([countContacts(db), readLastSyncedAt(db)]);
        lastSuccess.current = at;
        setStatus({ syncing: false, progress: null, lastSyncedAt: at, error: null, count });
      } catch (e) {
        if (controller.signal.aborted) return;
        const count = await countContacts(db).catch(() => 0);
        const message = e instanceof Error ? e.message : 'Contacts sync failed';
        setStatus((s) => ({ ...s, syncing: false, progress: null, error: message, count }));
      } finally {
        if (abort.current === controller) abort.current = null;
        running.current = null;
      }
    })();
    return running.current;
  }, [db, fetchPage]);

  const syncIfStale = useCallback(() => {
    const now = Date.now();
    if (running.current || now - lastAttempt.current < RETRY_AFTER_ERROR_MS) return;
    if (lastSuccess.current != null && now - lastSuccess.current < SYNC_INTERVAL_MS) return;
    void syncNow();
  }, [syncNow]);

  // Load what's already on the device, then sync if signed in. Signing out wipes the
  // local copy: it holds personal details of members across the state.
  useEffect(() => {
    if (authStatus === 'loading') return;
    let cancelled = false;
    (async () => {
      if (authStatus === 'signedOut') {
        abort.current?.abort();
        await running.current?.catch(() => {});
        await clearContacts(db);
        lastSuccess.current = null;
        lastAttempt.current = 0;
        if (!cancelled) {
          setStatus({ syncing: false, progress: null, lastSyncedAt: null, error: null, count: 0 });
          setVersion((v) => v + 1);
        }
        return;
      }
      const [count, at] = await Promise.all([countContacts(db), readLastSyncedAt(db)]);
      lastSuccess.current = at;
      if (cancelled) return;
      setStatus((s) => ({ ...s, count, lastSyncedAt: at }));
      syncIfStale();
    })();
    return () => {
      cancelled = true;
    };
  }, [authStatus, db, syncIfStale]);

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

  const value = useMemo(() => ({ status, version, syncNow }), [status, version, syncNow]);
  return <ContactsContext value={value}>{children}</ContactsContext>;
}

export function useContactsSync() {
  const ctx = use(ContactsContext);
  if (!ctx) throw new Error('useContactsSync must be used inside <ContactsProvider>');
  return ctx;
}
