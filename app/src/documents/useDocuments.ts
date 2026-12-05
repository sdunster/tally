import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusedOnce } from '@/tabs/focus';

import { useDocumentsContext } from './DocumentsContext';
import type { Document } from './types';

type Loaded = { key: string; documents: Document[] | null; error: string | null };

// The selected unit's (and folder's) documents, refetched after any change. `documents` is null
// until the current selection has loaded.
export function useDocuments() {
  const { api, location, folder, version } = useDocumentsContext();
  const key = `${location?.id}|${folder?.id ?? ''}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { key, documents: await api.documents(location.id, folder?.id ?? null), error: null };
    } catch (e) {
      next = { key, documents: null, error: e instanceof Error ? e.message : 'Couldn’t load documents' };
    }
    if (mine !== request.current) return;
    // Keep showing the old rows if a refetch of the same view fails.
    setLoaded((prev) => (next.error && prev?.key === key ? { ...prev, error: next.error } : next));
  }, [api, location, folder, key]);

  // Not until the screen is shown: a tab's screen mounts at launch.
  const shown = useFocusedOnce();
  useEffect(() => {
    if (shown) load();
  }, [shown, load, version]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const current = loaded?.key === key ? loaded : null;
  return { documents: current?.documents ?? null, error: current?.error ?? null, refreshing, refresh };
}
