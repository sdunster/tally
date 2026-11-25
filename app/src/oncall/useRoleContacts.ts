import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { useContactsSync } from '@/contacts/ContactsContext';
import { getContactsByIds, type ContactRow } from '@/contacts/db';

import type { OnCallPerson, OnCallRole } from './types';

const NONE = new Map<string, ContactRow>();

// The members in these roles who are in the local contacts database, by person ID, so
// their mobile and email can be offered. Re-reads when a contacts sync commits. (A unit
// contact's details come from the shared contacts; free text has none.)
export function useRoleContacts(roles: OnCallRole[] | null): Map<string, ContactRow> {
  const db = useSQLiteContext();
  const { version } = useContactsSync();
  const [loaded, setLoaded] = useState<{ key: string; contacts: Map<string, ContactRow> } | null>(null);
  const key = (roles ?? [])
    .flatMap((r) => [r.primary, ...r.secondaries])
    .flatMap((p) => (p?.kind === 'MEMBER' && p.id ? [p.id] : []))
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

// A member's entry in the map `useRoleContacts` returns; undefined for anyone else.
export function memberContact(contacts: Map<string, ContactRow>, p: OnCallPerson): ContactRow | undefined {
  return p.kind === 'MEMBER' && p.id ? contacts.get(p.id) : undefined;
}
