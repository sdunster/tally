import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockDirectoryApi } from '@/mocks/directory';

import { createDirectoryApi } from './api';
import type { DirectoryUnit } from './types';

type DirectoryContextValue = {
  // Every unit in the state, by name, or null until loaded.
  units: DirectoryUnit[] | null;
  error: string | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
};

const DirectoryContext = createContext<DirectoryContextValue | null>(null);

// The statewide unit directory, read once when the tabs open and on pull-to-refresh.
// Unlike the other apps it isn't narrowed to the units chosen in Profile: it's for
// looking up any unit.
export function DirectoryProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockDirectoryApi : createDirectoryApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [units, setUnits] = useState<DirectoryUnit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api.units().then(
        (next) => {
          setError(null);
          setUnits(next);
        },
        // Keep showing the units already loaded if a refresh fails.
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the units'),
      ),
    [api],
  );

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const value = useMemo(() => ({ units, error, refreshing, refresh }), [units, error, refreshing, refresh]);
  return <DirectoryContext value={value}>{children}</DirectoryContext>;
}

export function useDirectory() {
  const ctx = use(DirectoryContext);
  if (!ctx) throw new Error('useDirectory must be used inside DirectoryProvider');
  return ctx;
}
