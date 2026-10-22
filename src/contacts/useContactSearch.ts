import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useContactsSync } from './ContactsContext';
import { searchContacts, type ContactRow } from './db';

const PAGE_SIZE = 100;
// Wait for a pause in typing so a fast typist doesn't queue a query per keystroke.
const DEBOUNCE_MS = 120;

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

// Contacts matching `query`, in name order, read from the local database a page at a
// time. Re-runs when the query changes or a sync commits new data.
export function useContactSearch(input: string) {
  // Clearing the box should feel instant; only typing is debounced.
  const debounced = useDebounced(input, DEBOUNCE_MS);
  const query = input.trim() ? debounced : input;
  const db = useSQLiteContext();
  const { version } = useContactsSync();
  const [rows, setRows] = useState<ContactRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const loaded = useRef(0);
  const lastQuery = useRef(query);
  const request = useRef(0);

  useEffect(() => {
    const id = ++request.current;
    // Keep as many rows as were already showing when only the data changed, so the
    // list doesn't jump back to the top while a sync is filling it.
    const limit = lastQuery.current === query ? Math.max(PAGE_SIZE, loaded.current) : PAGE_SIZE;
    lastQuery.current = query;
    searchContacts(db, query, { limit })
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
        if (id === request.current) setLoading(false);
      });
  }, [db, query, version]);

  const loadMore = useCallback(() => {
    if (!hasMore || rows.length === 0) return;
    const id = ++request.current;
    searchContacts(db, query, { limit: PAGE_SIZE, after: rows[rows.length - 1] })
      .then((more) => {
        if (id !== request.current) return;
        const next = [...rows, ...more];
        loaded.current = next.length;
        setRows(next);
        setHasMore(more.length === PAGE_SIZE);
      })
      .catch(() => {});
  }, [db, query, rows, hasMore]);

  return { rows, loading, hasMore, loadMore };
}
