import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';
import { mockFetchPage } from '@/mocks/contacts';

import { createFetchPage } from './api';
import { SYNC_INTERVAL_MS, SYNC_PAGE_SIZE } from './config';
import { clearContacts, countContacts, countUnits } from './db';
import { readLastSync, syncContacts, type LastSync, type SyncProgress } from './sync';

export type ContactsSyncStatus = {
  syncing: boolean;
  progress: SyncProgress | null;
  lastSyncedAt: number | null;
  lastSync: LastSync | null;
  error: string | null;
  count: number;
  unitCount: number;
};

const EMPTY_STATUS: ContactsSyncStatus = {
  syncing: false,
  progress: null,
  lastSyncedAt: null,
  lastSync: null,
  error: null,
  count: 0,
  unitCount: 0,
};

// What's stored on the device, for the status.
async function readStored(db: SQLiteDatabase) {
  const [count, unitCount, lastSync] = await Promise.all([countContacts(db), countUnits(db), readLastSync(db)]);
  return { count, unitCount, lastSync, lastSyncedAt: lastSync?.at ?? null };
}

type ContactsContextValue = {
  status: ContactsSyncStatus;
  // Bumped whenever synced data is committed, so queries know to re-run.
  version: number;
  // Starts a sync now, or joins the one already running. Does nothing when sync is off.
  syncNow: () => Promise<void>;
  // Whether the user's instance has the member directory (CONTACT_SYNC). When it doesn't,
  // nothing is downloaded and Contacts shows only shared contacts.
  enabled: boolean;
};

const ContactsContext = createContext<ContactsContextValue | null>(null);

// Don't retry automatically more often than this after a failure (e.g. while offline).
const RETRY_AFTER_ERROR_MS = 60 * 1000;
// Launch (or sign-in) is busy with the requests the first screen needs; syncing
// automatically waits until after them. Syncing on request doesn't wait.
const LAUNCH_DELAY_MS = 12 * 1000;

export function ContactsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { status: authStatus, getAccessToken } = useAuth();
  const { has, loaded: featuresLoaded } = useInstanceFeatures();
  const enabled = has('CONTACT_SYNC');
  const [status, setStatus] = useState<ContactsSyncStatus>(EMPTY_STATUS);
  const [version, setVersion] = useState(0);
  const running = useRef<Promise<void> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const lastAttempt = useRef(0);
  const lastSuccess = useRef<number | null>(null);
  const notBefore = useRef(0);

  const fetchPage = useMemo(() => (mockAuth ? mockFetchPage : createFetchPage(getAccessToken)), [getAccessToken]);

  const syncNow = useCallback(() => {
    if (!enabled) return Promise.resolve();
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
        const stored = await readStored(db);
        lastSuccess.current = stored.lastSyncedAt;
        setStatus({ ...EMPTY_STATUS, ...stored });
      } catch (e) {
        if (controller.signal.aborted) return;
        const stored = await readStored(db).catch(() => null);
        const message = e instanceof Error ? e.message : 'Contacts sync failed';
        setStatus((s) => ({ ...s, ...stored, syncing: false, progress: null, error: message }));
      } finally {
        if (abort.current === controller) abort.current = null;
        running.current = null;
      }
    })();
    return running.current;
  }, [db, fetchPage, enabled]);

  const syncIfStale = useCallback(() => {
    const now = Date.now();
    if (now < notBefore.current) return;
    if (running.current || now - lastAttempt.current < RETRY_AFTER_ERROR_MS) return;
    if (lastSuccess.current != null && now - lastSuccess.current < SYNC_INTERVAL_MS) return;
    void syncNow();
  }, [syncNow]);

  // Load what's already on the device, then (shortly after) sync if signed in. Signing out
  // wipes the local copy: it holds personal details of members across the state.
  useEffect(() => {
    if (authStatus === 'loading') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      if (authStatus === 'signedOut') {
        abort.current?.abort();
        await running.current?.catch(() => {});
        await clearContacts(db);
        lastSuccess.current = null;
        lastAttempt.current = 0;
        if (!cancelled) {
          setStatus(EMPTY_STATUS);
          setVersion((v) => v + 1);
        }
        return;
      }
      if (!featuresLoaded) return;
      if (!enabled) {
        // The instance doesn't have the directory (or stopped having it): drop any copy.
        abort.current?.abort();
        await running.current?.catch(() => {});
        if ((await countContacts(db)) > 0 || (await countUnits(db)) > 0) await clearContacts(db);
        lastSuccess.current = null;
        if (!cancelled) {
          setStatus(EMPTY_STATUS);
          setVersion((v) => v + 1);
        }
        return;
      }
      notBefore.current = Date.now() + LAUNCH_DELAY_MS;
      const stored = await readStored(db);
      lastSuccess.current = stored.lastSyncedAt;
      if (cancelled) return;
      setStatus((s) => ({ ...s, ...stored }));
      timer = setTimeout(syncIfStale, Math.max(0, notBefore.current - Date.now()));
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authStatus, db, syncIfStale, enabled, featuresLoaded]);

  // While signed in, check again on returning to the foreground and every so often.
  useEffect(() => {
    if (authStatus !== 'signedIn' || !enabled) return;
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
  }, [authStatus, syncIfStale, enabled]);

  const value = useMemo(() => ({ status, version, syncNow, enabled }), [status, version, syncNow, enabled]);
  return <ContactsContext value={value}>{children}</ContactsContext>;
}

export function useContactsSync() {
  const ctx = use(ContactsContext);
  if (!ctx) throw new Error('useContactsSync must be used inside <ContactsProvider>');
  return ctx;
}
