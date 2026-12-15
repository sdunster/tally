import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/auth/AuthContext';
import { ContactsContext, type ContactsSyncStatus, type SyncProgress } from '@/contacts/ContactsContext';
import {
  applyPage,
  clearContacts,
  countContacts,
  countUnits,
  getState,
  replaceSharedContacts,
  replaceUnits,
  setState,
  writeTransaction,
} from '@/contacts/db';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';

import { mockFetchPage } from './contacts';

const PAGE_SIZE = 1000;

// Loads the mock members, units and shared contacts into the tables Contacts reads, a page
// at a time. Once the members are in, later loads only bring the shared contacts up to date.
async function load(db: SQLiteDatabase, signal: AbortSignal, onPage: (progress: SyncProgress) => void) {
  let cursor = await getState(db, 'cursor');
  let received = 0;
  let total: number | undefined;
  for (;;) {
    const page = await mockFetchPage(cursor, PAGE_SIZE);
    await writeTransaction(db, async (txn) => {
      // Signing out empties the tables; don't write a late page back into them.
      if (signal.aborted) return;
      await applyPage(txn, page.contacts, 1);
      if (page.units) await replaceUnits(txn, page.units);
      if (page.sharedContacts) await replaceSharedContacts(txn, page.sharedContacts);
      await setState(txn, { cursor: page.nextCursor, ...(page.hasMore ? {} : { lastSyncedAt: Date.now() }) });
    });
    if (signal.aborted) return;
    cursor = page.nextCursor;
    received += page.contacts.length;
    total = page.total ?? total;
    onPage({ received, total });
    if (!page.hasMore) return;
  }
}

async function readStored(db: SQLiteDatabase) {
  const [count, unitCount, at] = await Promise.all([countContacts(db), countUnits(db), getState(db, 'lastSyncedAt')]);
  return { count, unitCount, lastSyncedAt: at ? Number(at) : null };
}

const EMPTY: ContactsSyncStatus = {
  syncing: false,
  progress: null,
  lastSyncedAt: null,
  error: null,
  count: 0,
  unitCount: 0,
};

// ContactsProvider for mock mode: 12,000 generated members, at about the size of
// SESLogin's directory.
export function MockContactsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { status: authStatus } = useAuth();
  const enabled = useInstanceFeatures().has('CONTACT_SYNC');
  const [status, setStatus] = useState(EMPTY);
  const [version, setVersion] = useState(0);
  const running = useRef<Promise<void> | null>(null);
  const abort = useRef<AbortController | null>(null);

  const syncNow = useCallback(() => {
    running.current ??= (async () => {
      const controller = new AbortController();
      abort.current = controller;
      setStatus((s) => ({ ...s, syncing: true, progress: null, error: null }));
      try {
        await load(db, controller.signal, (progress) => {
          setStatus((s) => ({ ...s, progress }));
          setVersion((v) => v + 1);
        });
        if (!controller.signal.aborted) setStatus({ ...EMPTY, ...(await readStored(db)) });
      } catch (e) {
        const error = e instanceof Error ? e.message : 'Contacts sync failed';
        setStatus((s) => ({ ...s, syncing: false, progress: null, error }));
      } finally {
        running.current = null;
      }
    })();
    return running.current;
  }, [db]);

  useEffect(() => {
    if (authStatus === 'loading') return;
    let cancelled = false;
    (async () => {
      if (authStatus === 'signedIn') {
        const stored = await readStored(db);
        if (cancelled) return;
        setStatus((s) => ({ ...s, ...stored }));
        void syncNow();
        return;
      }
      abort.current?.abort();
      await running.current;
      await writeTransaction(db, clearContacts);
      if (cancelled) return;
      setStatus(EMPTY);
      setVersion((v) => v + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [authStatus, db, syncNow]);

  const value = useMemo(() => ({ status, version, syncNow, enabled }), [status, version, syncNow, enabled]);
  return <ContactsContext value={value}>{children}</ContactsContext>;
}
