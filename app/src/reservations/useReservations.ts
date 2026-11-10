import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusedOnce } from '@/tabs/focus';

import { useReservationsContext } from './ReservationsContext';
import type { Reservation } from './types';

type Loaded = { key: string; items: Reservation[] | null; error: string | null };

// The selected unit's reservations ending after `endingAfter` (default now: upcoming and
// under way), refetched after any change. `items` is null until the current unit has loaded.
export function useReservations(endingAfter?: number) {
  const { api, location, version } = useReservationsContext();
  const key = `${location?.id ?? ''}:${endingAfter ?? ''}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { key, items: await api.list(location.id, endingAfter), error: null };
    } catch (e) {
      next = { key, items: null, error: e instanceof Error ? e.message : 'Couldn’t load reservations' };
    }
    if (mine !== request.current) return;
    // Keep showing the old rows if a refetch of the same unit fails.
    setLoaded((prev) => (next.error && prev?.key === key ? { ...prev, error: next.error } : next));
  }, [api, location, key, endingAfter]);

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
  return { items: current?.items ?? null, error: current?.error ?? null, refreshing, refresh };
}
