import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusedOnce } from '@/tabs/focus';

import { useNotesContext } from './NotesContext';
import type { Note } from './types';

type Loaded = { key: string; notes: Note[] | null; error: string | null };

// The selected unit's (and folder's) notes, refetched after any change. `notes` is null
// until the current selection has loaded.
export function useNotes() {
  const { api, location, folder, version } = useNotesContext();
  const key = `${location?.id}|${folder?.id ?? ''}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { key, notes: await api.notes(location.id, folder?.id ?? null), error: null };
    } catch (e) {
      next = { key, notes: null, error: e instanceof Error ? e.message : 'Couldn’t load notes' };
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
  return { notes: current?.notes ?? null, error: current?.error ?? null, refreshing, refresh };
}

// Whether a note's title contains the search text, ignoring case and surrounding
// spaces — the same rule as SESLogin's `Location.notes(search:)`.
export function titleMatches(title: string, search: string): boolean {
  const q = search.trim().toLowerCase();
  return !q || title.toLowerCase().includes(q);
}

// "Edited 2:05 pm" today, otherwise e.g. "Edited 3 Nov" (with the year when it isn't this one).
export function formatEdited(unixSeconds: number, now: Date = new Date()): string {
  const date = new Date(unixSeconds * 1000);
  const tz = 'Australia/Sydney';
  const day = (d: Date) => d.toLocaleDateString('en-AU', { timeZone: tz });
  if (day(date) === day(now)) {
    return `Edited ${date.toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}`;
  }
  const sameYear =
    date.toLocaleDateString('en-AU', { timeZone: tz, year: 'numeric' }) ===
    now.toLocaleDateString('en-AU', { timeZone: tz, year: 'numeric' });
  return `Edited ${date.toLocaleDateString('en-AU', {
    timeZone: tz,
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  })}`;
}

// A note's full date and time, e.g. "Mon 3 Nov 2025, 2:05 pm".
export function formatNoteTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString('en-AU', {
    timeZone: 'Australia/Sydney',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
