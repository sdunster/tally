import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusedOnce } from '@/tabs/focus';

import { useLocate } from './LocateContext';
import type { LocationShare } from './types';

// How often an open screen re-reads who is sharing: shares update every 1 to 5 minutes.
const POLL_MS = 30_000;

type Loaded = { locationId: string; shares: LocationShare[] | null; error: string | null };

// Everyone sharing with a unit, re-read every 30 seconds while the screen is focused, and
// whenever this device's own share changes. `shares` is null until the unit has loaded.
export function useLocationShares(locationId: string | null | undefined) {
  const { api, sharer } = useLocate();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!locationId) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { locationId, shares: await api.locationShares(locationId), error: null };
    } catch (e) {
      next = { locationId, shares: null, error: e instanceof Error ? e.message : 'Couldn’t load who is sharing' };
    }
    if (mine !== request.current) return;
    // Keep showing the last list if a refetch fails.
    setLoaded((prev) => (next.error && prev?.locationId === locationId ? { ...prev, error: next.error } : next));
  }, [api, locationId]);

  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(load, POLL_MS);
      return () => clearInterval(timer);
    }, [load]),
  );

  // Show this device's own share starting, moving and stopping without waiting, once the
  // screen has been shown (a tab's screen mounts at launch).
  const shown = useFocusedOnce();
  const ownKey = `${sharer.share?.startedAt ?? ''}:${sharer.lastSentAt ?? ''}:${sharer.stopped?.at ?? ''}`;
  useEffect(() => {
    if (shown) load();
  }, [shown, load, ownKey]);

  const current = loaded?.locationId === locationId ? loaded : null;
  return { shares: current?.shares ?? null, error: current?.error ?? null, refresh: load };
}
