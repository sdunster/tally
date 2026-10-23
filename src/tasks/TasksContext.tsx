import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockTasksApi } from '@/mocks/tasks';
import { useFilteredUnits } from '@/units/UnitsContext';

import { createTasksApi } from './api';
import type { TaskList, TaskLocation, TasksApi } from './types';

const SELECTION_KEY = 'tally.tasks.selection';

const NO_LISTS: TaskList[] = [];

type Selection = { locationId: string | null; listId: string | null };

type TasksContextValue = {
  api: TasksApi;
  locations: TaskLocation[] | null;
  lists: TaskList[];
  location: TaskLocation | null;
  // The selected list, or null for every task at the location.
  list: TaskList | null;
  error: string | null;
  select: (locationId: string, listId: string | null) => void;
  // Re-read the locations and the selected location's lists.
  reload: () => Promise<void>;
  // Bumped after any change, so open views know to refetch.
  version: number;
  changed: () => void;
};

const TasksContext = createContext<TasksContextValue | null>(null);

// Which unit and list Tasks is showing, remembered between launches, plus the API.
export function TasksProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockTasksApi : createTasksApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [allLocations, setLocations] = useState<TaskLocation[] | null>(null);
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(allLocations);
  const [loadedLists, setLoadedLists] = useState<{ locationId: string; lists: TaskList[] } | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const changed = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    getItem(SELECTION_KEY)
      .then((raw) => setSelection(raw ? (JSON.parse(raw) as Selection) : { locationId: null, listId: null }))
      .catch(() => setSelection({ locationId: null, listId: null }));
  }, []);

  const select = useCallback((locationId: string, listId: string | null) => {
    const next = { locationId, listId };
    setSelection(next);
    setItem(SELECTION_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const loadLocations = useCallback(
    () =>
      api.locations().then(
        (l) => {
          setError(null);
          setLocations(l);
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load your units'),
      ),
    [api],
  );

  useEffect(() => {
    loadLocations();
  }, [loadLocations]);

  const reload = useCallback(async () => {
    setError(null);
    await loadLocations();
  }, [loadLocations]);

  // The remembered unit, or the first one if it's gone (or nothing was remembered).
  const location = locations?.find((l) => l.id === selection?.locationId) ?? (selection && locations?.[0]) ?? null;

  useEffect(() => {
    if (!location) return;
    let cancelled = false;
    api
      .taskLists(location.id)
      .catch(() => [])
      .then((l) => !cancelled && setLoadedLists({ locationId: location.id, lists: l }));
    return () => {
      cancelled = true;
    };
  }, [api, location, version]);
  const lists = loadedLists && loadedLists.locationId === location?.id ? loadedLists.lists : NO_LISTS;

  const list =
    (location && selection?.locationId === location.id && lists.find((l) => l.id === selection.listId)) || null;

  const value = useMemo(
    () => ({ api, locations, lists, location, list, error, select, reload, version, changed }),
    [api, locations, lists, location, list, error, select, reload, version, changed],
  );
  return <TasksContext value={value}>{children}</TasksContext>;
}

export function useTasksContext() {
  const ctx = use(TasksContext);
  if (!ctx) throw new Error('useTasksContext must be used inside TasksProvider');
  return ctx;
}
