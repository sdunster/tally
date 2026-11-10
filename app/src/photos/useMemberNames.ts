import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { useAuth } from '@/auth/AuthContext';
import { useContactsSync } from '@/contacts/ContactsContext';
import { getContactsByIds, type ContactRow } from '@/contacts/db';

export const UNKNOWN_MEMBER = 'A member';

// A member as the directory names them: preferred name (else first name) and last name.
export function memberDisplayName(c: Pick<ContactRow, 'firstName' | 'lastName' | 'preferredName'>): string {
  return `${c.preferredName || c.firstName} ${c.lastName}`.trim() || UNKNOWN_MEMBER;
}

// Who uploaded a photo, for its overlay: "You", their name from the directory stored on
// the device, or "A member" if they aren't in it (yet).
export function uploaderLabel(
  personId: string | null,
  myId: string | undefined,
  contacts: Map<string, ContactRow>,
): string {
  if (!personId) return UNKNOWN_MEMBER;
  if (personId === myId) return 'You';
  const contact = contacts.get(personId);
  return contact ? memberDisplayName(contact) : UNKNOWN_MEMBER;
}

const NONE = new Map<string, ContactRow>();

// The members with these person IDs who are in the local contacts database, by ID.
export function useMembers(ids: (string | null)[]): Map<string, ContactRow> {
  const db = useSQLiteContext();
  const { version } = useContactsSync();
  const [loaded, setLoaded] = useState<{ key: string; contacts: Map<string, ContactRow> } | null>(null);
  const key = [...new Set(ids.filter((id): id is string => !!id))].sort().join(',');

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

  return key && loaded ? loaded.contacts : NONE;
}

// "You" / name / "A member" for one photo's uploader.
export function useUploaderName(personId: string | null): string {
  const { user } = useAuth();
  const contacts = useMembers([personId]);
  return uploaderLabel(personId, user?.id, contacts);
}
