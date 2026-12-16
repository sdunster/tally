import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useContactsSync } from './ContactsContext';
import { searchContacts, type ContactRow } from './db';

const PAGE_SIZE = 100;
const NO_ROWS: ContactRow[] = [];
// Wait for a pause in typing so a fast typist doesn't queue a query per keystroke.
export const DEBOUNCE_MS = 120;

export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

// Contacts matching `query`, in name order, read from the local database a page at a
// time. Re-runs when the query changes or a sync commits new data. A blank query
// matches nobody: the full list is only reached through search. With `locationId` it
// searches one unit's members instead, and a blank query lists them all.
export function useContactSearch(input: string, { locationId }: { locationId?: string } = {}) {
  // Clearing the box should feel instant; only typing is debounced.
  const debounced = useDebounced(input, DEBOUNCE_MS);
  const query = input.trim() ? debounced : input;
  const blank = !query.trim() && !locationId;
  const db = useSQLiteContext();
  const { version } = useContactsSync();
  const [rows, setRows] = useState<ContactRow[]>([]);
  // The query `rows` are for. Until it catches up, the old rows stay on screen and the
  // search counts as loading.
  const [rowsQuery, setRowsQuery] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const loaded = useRef(0);
  const lastQuery = useRef(query);
  const request = useRef(0);

  useEffect(() => {
    if (blank) return;
    const id = ++request.current;
    // Keep as many rows as were already showing when only the data changed, so the
    // list doesn't jump back to the top while a sync is filling it.
    const limit = lastQuery.current === query ? Math.max(PAGE_SIZE, loaded.current) : PAGE_SIZE;
    lastQuery.current = query;
    searchContacts(db, query, { limit, locationId })
      .then((result) => {
        if (id !== request.current) return;
        loaded.current = result.length;
        setRows(result);
        setHasMore(result.length === limit);
      })
      .catch(() => {
        if (id === request.current) setRows([]);
      })
      .finally(() => {
        if (id === request.current) setRowsQuery(query);
      });
  }, [db, query, blank, locationId, version]);

  const loadMore = useCallback(() => {
    if (blank || !hasMore || rows.length === 0) return;
    const id = ++request.current;
    searchContacts(db, query, { limit: PAGE_SIZE, after: rows[rows.length - 1], locationId })
      .then((more) => {
        if (id !== request.current) return;
        const next = [...rows, ...more];
        loaded.current = next.length;
        setRows(next);
        setHasMore(more.length === PAGE_SIZE);
      })
      .catch(() => {});
  }, [db, query, blank, locationId, rows, hasMore]);

  if (blank) return { rows: NO_ROWS, loading: false, hasMore: false, loadMore };
  return { rows, loading: rowsQuery !== query, hasMore, loadMore };
}
