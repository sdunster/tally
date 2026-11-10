import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useReservationsContext } from '@/reservations/ReservationsContext';
import { useFocusedOnce } from '@/tabs/focus';

import { useCalendarContext } from './CalendarContext';
import { dayWindow, toItems, type CalendarItem } from './time';
import type { CalendarOccurrence, CalendarReservation } from './types';

type Loaded = {
  key: string;
  occurrences: CalendarOccurrence[] | null;
  reservations: CalendarReservation[];
  error: string | null;
};

// Everything in the selected unit's calendar from `first` to `last` (local days): its
// events' occurrences and its equipment reservations, refetched after any change to
// either. `items` is null until that window has loaded.
export function useCalendarItems(first: string, last: string) {
  const { api, location, calendars, version } = useCalendarContext();
  const reservations = useReservationsContext();
  const key = location ? `${location.id}|${first}|${last}` : '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    const { from, to } = dayWindow(first, last);
    let next: Loaded;
    try {
      const [occurrences, booked] = await Promise.all([
        api.occurrences(location.id, from, to),
        // Reservations are a bonus: if they can't be read, still show the events.
        api.reservations(location.id, from, to).catch(() => [] as CalendarReservation[]),
      ]);
      next = { key, occurrences, reservations: booked, error: null };
    } catch (e) {
      next = {
        key,
        occurrences: null,
        reservations: [],
        error: e instanceof Error ? e.message : 'Couldn’t load the calendar',
      };
    }
    if (mine !== request.current) return;
    // Keep showing the old window if a refetch of the same one fails.
    setLoaded((prev) => (next.error && prev?.key === key ? { ...prev, error: next.error } : next));
  }, [api, location, first, last, key]);

  // Not until the screen is shown: a tab's screen mounts at launch.
  const shown = useFocusedOnce();
  useEffect(() => {
    if (shown) load();
  }, [shown, load, version, reservations.version]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const current = loaded?.key === key ? loaded : null;
  const items: CalendarItem[] | null = useMemo(
    () => (current?.occurrences ? toItems(current.occurrences, current.reservations, calendars) : null),
    [current, calendars],
  );
  return { items, error: current?.error ?? null, refreshing, refresh };
}
