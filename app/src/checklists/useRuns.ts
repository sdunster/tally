import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusedOnce } from '@/tabs/focus';

import { useChecklists } from './ChecklistsContext';
import { RUNS_PAGE } from './runs';
import type { ChecklistRunSummary, RunState } from './types';

type Loaded = { key: string; runs: ChecklistRunSummary[] | null; error: string | null; more: boolean };

// A unit's runs in one state, most recently started first, optionally one checklist's:
// refetched after any change. Finished runs come a page at a time, with `loadMore` for
// earlier ones. `runs` is null until the current choice has loaded.
export function useRuns(locationId: string | null, state: RunState, checklistId?: string) {
  const { api, version } = useChecklists();
  const key = `${locationId}|${state}|${checklistId ?? ''}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // How many finished runs to show: grows with each `loadMore`.
  const [want, setWant] = useState({ key, count: RUNS_PAGE });
  const count = want.key === key ? want.count : RUNS_PAGE;
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!locationId) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      // One more than shown, to know whether there are earlier ones.
      const filter = state === 'FINISHED' ? { checklistId, limit: count + 1 } : { checklistId };
      const runs = await api.runs(locationId, state, filter);
      const more = state === 'FINISHED' && runs.length > count;
      next = { key, runs: more ? runs.slice(0, count) : runs, error: null, more };
    } catch (e) {
      next = { key, runs: null, error: e instanceof Error ? e.message : 'Couldn’t load checklists', more: false };
    }
    if (mine !== request.current) return;
    // Keep showing the old rows if a refetch of the same list fails.
    setLoaded((prev) => (next.error && prev?.key === key ? { ...prev, error: next.error } : next));
  }, [api, locationId, state, checklistId, count, key]);

  // Not until the screen is shown: a tab's screen mounts at launch.
  const shown = useFocusedOnce();
  useEffect(() => {
    if (shown) load();
  }, [shown, load, version]);

  const loadMore = useCallback(() => setWant({ key, count: count + RUNS_PAGE }), [key, count]);

  const current = loaded?.key === key ? loaded : null;
  return {
    runs: current?.runs ?? null,
    error: current?.error ?? null,
    more: current?.more ?? false,
    reload: load,
    loadMore,
  };
}
