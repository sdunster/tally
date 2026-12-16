import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useContactsSync } from '@/contacts/ContactsContext';
import type { ContactRow } from '@/contacts/db';
import { DEBOUNCE_MS, useDebounced } from '@/contacts/useContactSearch';
import { useOffline } from '@/offline/OfflineContext';
import { isInstanceScope, type SyncType } from '@/offline/types';
import { useUnits } from '@/units/UnitsContext';

import { searchMembers, searchRecords, type SearchGroup } from './db';

// How many of each type to show at first, and at most: past that, typing more of it is
// quicker than scrolling.
export const FIRST = 5;
export const MOST = 200;

export type Found = {
  members: ContactRow[];
  // There are more members than these.
  moreMembers: boolean;
  groups: SearchGroup[];
};

const NOTHING: Found = { members: [], moreMembers: false, groups: [] };

// What in the offline copy matches `input`. Looks again when a sync or an edit changes it.
// `expanded` are the types to show all of.
export function useSearch(input: string, expanded: ReadonlySet<SyncType>): { found: Found; loading: boolean } {
  // Clearing the box should feel instant; only typing is debounced.
  const debounced = useDebounced(input, DEBOUNCE_MS);
  const query = input.trim() ? debounced.trim() : '';
  const db = useSQLiteContext();
  const { version, status } = useOffline();
  const { version: contactsVersion } = useContactsSync();
  const { filterUnits } = useUnits();
  // Only the units chosen in Profile, as in the apps that results open.
  const hidden = useMemo(() => {
    const units = status.scopes.filter((s) => !isInstanceScope(s.scope)).map((s) => ({ id: s.scope }));
    const shown = filterUnits(units);
    return shown ? units.map((u) => u.id).filter((id) => !shown.some((u) => u.id === id)) : [];
  }, [status.scopes, filterUnits]);
  // The query `found` is for. Until it catches up, the old results stay on screen.
  const [answer, setAnswer] = useState<{ query: string; found: Found }>({ query: '', found: NOTHING });
  const request = useRef(0);

  useEffect(() => {
    const id = ++request.current;
    if (!query) return;
    const limit = (type: SyncType) => (expanded.has(type) ? MOST : FIRST);
    const most = limit('MEMBER');
    Promise.all([searchMembers(db, query, most + 1), searchRecords(db, query, { limit, hidden })])
      .then(
        ([members, groups]) => ({ members: members.slice(0, most), moreMembers: members.length > most, groups }),
        () => NOTHING,
      )
      .then((found) => {
        if (id === request.current) setAnswer({ query, found });
      });
  }, [db, query, expanded, hidden, version, contactsVersion]);

  if (!query) return { found: NOTHING, loading: input.trim() !== '' };
  return { found: answer.query ? answer.found : NOTHING, loading: answer.query !== query };
}
