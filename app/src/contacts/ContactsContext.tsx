import { useSQLiteContext } from 'expo-sqlite';
import { use, useEffect, useMemo, useState, type ReactNode } from 'react';

import { mockAuth } from '@/auth/config';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';
import { MockContactsProvider } from '@/mocks/MockContactsProvider';
import { useOffline } from '@/offline/OfflineContext';

import { ContactsContext } from './context';
import { countContacts, countUnits } from './db';

// Contacts as stored on the device. They're part of the offline copy, which fills their
// tables as it syncs (src/offline/contacts.ts) and empties them on signing out.
function OfflineContactsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const enabled = useInstanceFeatures().has('CONTACT_SYNC');
  const { status: offline, version, syncNow } = useOffline();
  const [counts, setCounts] = useState({ count: 0, unitCount: 0 });

  useEffect(() => {
    let cancelled = false;
    Promise.all([countContacts(db), countUnits(db)]).then(
      ([count, unitCount]) => {
        if (!cancelled) setCounts({ count, unitCount });
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [db, version]);

  const { syncing, lastSyncedAt, error } = offline;
  const value = useMemo(
    () => ({ status: { syncing, lastSyncedAt, error, progress: null, ...counts }, version, syncNow, enabled }),
    [syncing, lastSyncedAt, error, counts, version, syncNow, enabled],
  );
  return <ContactsContext value={value}>{children}</ContactsContext>;
}

// The mock API has no change feed, so mock mode fills the tables itself.
export function ContactsProvider({ children }: { children: ReactNode }) {
  if (mockAuth) return <MockContactsProvider>{children}</MockContactsProvider>;
  return <OfflineContactsProvider>{children}</OfflineContactsProvider>;
}

export function useContactsSync() {
  const ctx = use(ContactsContext);
  if (!ctx) throw new Error('useContactsSync must be used inside <ContactsProvider>');
  return ctx;
}
