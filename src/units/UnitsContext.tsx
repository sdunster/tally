import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { deleteItem, getItem, setItem } from '@/auth/storage';
import { mockUnitsApi } from '@/mocks/units';

import { createUnitsApi } from './api';
import type { Unit } from './types';

const SELECTION_KEY = 'tally.units.selected';

type UnitsContextValue = {
  // Every unit the user can access, or null until loaded.
  units: Unit[] | null;
  homeUnitId: string | null;
  error: string | null;
  // The units chosen in Profile, or null for all of them. undefined until the stored
  // choice has been read.
  selectedIds: string[] | null | undefined;
  setSelectedIds: (ids: string[] | null) => void;
  reload: () => Promise<void>;
  // Narrows a feature's own unit list to the chosen units. Null while either is still
  // loading. If none of the chosen units are in the list (say, access was removed),
  // the whole list is returned rather than nothing.
  filterUnits: <T extends { id: string }>(list: T[] | null) => T[] | null;
};

const UnitsContext = createContext<UnitsContextValue | null>(null);

// Which units the user wants to work with, chosen in Profile and remembered on the
// device. Users with access to many units (super users) use it so every feature isn't
// a list of the whole state. Cleared on sign-out.
export function UnitsProvider({ children }: { children: ReactNode }) {
  const { status, getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockUnitsApi : createUnitsApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [homeUnitId, setHomeUnitId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIdsState] = useState<string[] | null | undefined>(undefined);

  const load = useCallback(
    () =>
      api.units().then(
        (r) => {
          setError(null);
          setUnits(r.units);
          setHomeUnitId(r.homeUnitId);
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load your units'),
      ),
    [api],
  );

  useEffect(() => {
    if (status === 'signedIn') {
      getItem(SELECTION_KEY)
        .then((raw) => setSelectedIdsState(raw ? (JSON.parse(raw) as string[]) : null))
        .catch(() => setSelectedIdsState(null));
      load();
    } else if (status === 'signedOut') {
      // The next person to sign in on this device starts with all their units.
      deleteItem(SELECTION_KEY)
        .catch(() => {})
        .then(() => {
          setUnits(null);
          setHomeUnitId(null);
          setError(null);
          setSelectedIdsState(undefined);
        });
    }
  }, [status, load]);

  const setSelectedIds = useCallback((ids: string[] | null) => {
    setSelectedIdsState(ids);
    (ids ? setItem(SELECTION_KEY, JSON.stringify(ids)) : deleteItem(SELECTION_KEY)).catch(() => {});
  }, []);

  const reload = useCallback(async () => {
    setError(null);
    await load();
  }, [load]);

  const filterUnits = useCallback(
    <T extends { id: string }>(list: T[] | null): T[] | null => {
      if (!list || selectedIds === undefined) return null;
      if (!selectedIds) return list;
      const chosen = list.filter((l) => selectedIds.includes(l.id));
      return chosen.length ? chosen : list;
    },
    [selectedIds],
  );

  const value = useMemo(
    () => ({ units, homeUnitId, error, selectedIds, setSelectedIds, reload, filterUnits }),
    [units, homeUnitId, error, selectedIds, setSelectedIds, reload, filterUnits],
  );
  return <UnitsContext value={value}>{children}</UnitsContext>;
}

export function useUnits() {
  const ctx = use(UnitsContext);
  if (!ctx) throw new Error('useUnits must be used inside UnitsProvider');
  return ctx;
}

// A feature's unit list narrowed to the units chosen in Profile.
export function useFilteredUnits<T extends { id: string }>(list: T[] | null): T[] | null {
  const { filterUnits } = useUnits();
  return useMemo(() => filterUnits(list), [filterUnits, list]);
}
