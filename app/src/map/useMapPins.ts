import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusedOnce } from '@/tabs/focus';

import { useMapContext } from './MapContext';
import type { MapPin } from './types';

type Loaded = { key: string; pins: MapPin[] | null; error: string | null };

// The selected unit's (and layer's) pins, refetched after any change. `pins` is null
// until the current selection has loaded.
export function useMapPins() {
  const { api, location, layer, version } = useMapContext();
  const key = `${location?.id}|${layer?.id ?? ''}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { key, pins: await api.mapPins(location.id, layer?.id ?? null), error: null };
    } catch (e) {
      next = { key, pins: null, error: e instanceof Error ? e.message : 'Couldn’t load the map' };
    }
    if (mine !== request.current) return;
    // Keep showing the old pins if a refetch of the same view fails.
    setLoaded((prev) => (next.error && prev?.key === key ? { ...prev, error: next.error } : next));
  }, [api, location, layer, key]);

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
  return { pins: current?.pins ?? null, key, error: current?.error ?? null, refreshing, refresh };
}
