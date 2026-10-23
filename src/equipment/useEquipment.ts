import { useCallback, useEffect, useRef, useState } from 'react';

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

  useEffect(() => {
    load();
  }, [load, version]);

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

const TZ = 'Australia/Sydney';

// "2:05 pm" today, otherwise e.g. "3 Nov" (with the year when it isn't this one).
export function formatWhen(unixSeconds: number, now: Date = new Date()): string {
  const date = new Date(unixSeconds * 1000);
  const day = (d: Date) => d.toLocaleDateString('en-AU', { timeZone: TZ });
  if (day(date) === day(now)) {
    return date.toLocaleTimeString('en-AU', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  }
  const year = (d: Date) => d.toLocaleDateString('en-AU', { timeZone: TZ, year: 'numeric' });
  return date.toLocaleDateString('en-AU', {
    timeZone: TZ,
    day: 'numeric',
    month: 'short',
    ...(year(date) === year(now) ? {} : { year: 'numeric' }),
  });
}

// A log entry's full date and time, e.g. "Mon 3 Nov 2025, 2:05 pm".
export function formatLogTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString('en-AU', {
    timeZone: TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
