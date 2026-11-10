import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { useContactsSync } from '@/contacts/ContactsContext';
import { getContactsByIds, type ContactRow } from '@/contacts/db';

import type { OnCallRole } from './types';

const NONE = new Map<string, ContactRow>();

// Everyone in these roles who is in the local contacts database, by person ID, so
// their mobile and email can be offered. Re-reads when a contacts sync commits.
export function useRoleContacts(roles: OnCallRole[] | null): Map<string, ContactRow> {
  const db = useSQLiteContext();
  const { version } = useContactsSync();
  const [loaded, setLoaded] = useState<{ key: string; contacts: Map<string, ContactRow> } | null>(null);
  const key = (roles ?? [])
    .flatMap((r) => [r.primary?.id, ...r.secondaries.map((s) => s.id)])
    .filter((id): id is string => !!id)
    .join(',');

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    getContactsByIds(db, key.split(','))
      .then((contacts) => !cancelled && setLoaded({ key, contacts }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [db, key, version]);

  // Until the current people have loaded, keep showing what was last found for them.
  return key && loaded ? loaded.contacts : NONE;
}
