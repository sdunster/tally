import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusedOnce } from '@/tabs/focus';

import { useTasksContext } from './TasksContext';
import type { Task, TaskView } from './types';

type Loaded = { key: string; tasks: Task[] | null; error: string | null };

// The selected unit's (and list's) tasks for one view, refetched after any change.
// `tasks` is null until the current selection has loaded.
export function useTasks(view: TaskView) {
  const { api, location, list, version } = useTasksContext();
  const key = `${location?.id}|${list?.id ?? ''}|${view}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { key, tasks: await api.tasks(location.id, view, list?.id ?? null), error: null };
    } catch (e) {
      next = { key, tasks: null, error: e instanceof Error ? e.message : 'Couldn’t load tasks' };
    }
    if (mine !== request.current) return;
    // Keep showing the old rows if a refetch of the same view fails.
    setLoaded((prev) => (next.error && prev?.key === key ? { ...prev, error: next.error } : next));
  }, [api, location, list, view, key]);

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
  return { tasks: current?.tasks ?? null, error: current?.error ?? null, refreshing, refresh };
}
