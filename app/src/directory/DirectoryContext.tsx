import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useContactsSync } from '@/contacts/ContactsContext';
import { readUnits } from '@/contacts/db';

import type { DirectoryUnit } from './types';

type DirectoryContextValue = {
  // Every unit in the state, by name, or null until loaded.
  units: DirectoryUnit[] | null;
  error: string | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
};

const DirectoryContext = createContext<DirectoryContextValue | null>(null);

// The statewide unit directory. SESLogin sends it in the same sync feed as the contacts,
// so it's stored on the device and works offline; this re-reads it whenever a sync
// commits. Unlike the other apps it isn't narrowed to the units chosen in Profile: it's
// for looking up any unit.
export function DirectoryProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { status, version, syncNow } = useContactsSync();
  const [stored, setStored] = useState<DirectoryUnit[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    readUnits(db).then(
      (next) => {
        if (!cancelled) setStored(next);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [db, version]);

  // Nothing stored yet means the first sync hasn't delivered the units: keep showing the
  // spinner while it runs, and its error if it fails.
  const empty = !stored?.length;
  const units = empty && (status.syncing || !status.lastSyncedAt) && !status.error ? null : stored;
  const error = status.error ? (empty ? status.error : 'Couldn’t update · showing saved units') : null;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await syncNow();
    setRefreshing(false);
  }, [syncNow]);

  const value = useMemo(() => ({ units, error, refreshing, refresh }), [units, error, refreshing, refresh]);
  return <DirectoryContext value={value}>{children}</DirectoryContext>;
}

export function useDirectory() {
  const ctx = use(DirectoryContext);
  if (!ctx) throw new Error('useDirectory must be used inside DirectoryProvider');
  return ctx;
}
