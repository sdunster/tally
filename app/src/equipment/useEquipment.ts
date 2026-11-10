import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusedOnce } from '@/tabs/focus';

import { useEquipmentContext } from './EquipmentContext';
import type { Equipment } from './types';

type Loaded = { key: string; items: Equipment[] | null; error: string | null };

// The selected unit's equipment, refetched after any change. `items` is null until the
// current unit has loaded.
export function useEquipment() {
  const { api, location, version } = useEquipmentContext();
  const key = location?.id ?? '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { key, items: await api.list(location.id), error: null };
    } catch (e) {
      next = { key, items: null, error: e instanceof Error ? e.message : 'Couldn’t load equipment' };
    }
    if (mine !== request.current) return;
    // Keep showing the old rows if a refetch of the same unit fails.
    setLoaded((prev) => (next.error && prev?.key === key ? { ...prev, error: next.error } : next));
  }, [api, location, key]);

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

// Whether equipment matches the search text: it appears in the name or description,
// ignoring case and surrounding spaces — the same rule as SESLogin's
// `Location.equipment(search:)`.
export function matches(item: Pick<Equipment, 'name' | 'description'>, search: string): boolean {
  const q = search.trim().toLowerCase();
  return !q || item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
}
