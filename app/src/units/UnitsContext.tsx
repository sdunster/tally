import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { deleteItem, getItem, setItem } from '@/auth/storage';
import { getState, setState } from '@/contacts/db';
import { mockUnitsApi } from '@/mocks/units';
import { isConnectionError } from '@/offline/reads';

import { createUnitsApi } from './api';
import type { Membership, Unit, UnitsApi } from './types';

const SELECTION_KEY = 'tally.units.selected';
// The last units loaded, in tally.db's sync_state, which is emptied on signing out.
const STORED_KEY = 'units';

type Loaded = Awaited<ReturnType<UnitsApi['units']>>;

type UnitsContextValue = {
  // Every unit the user can access, or null until loaded.
  units: Unit[] | null;
  // The units the user belongs to, with their role, by name. Null until loaded.
  memberships: Membership[] | null;
  primaryUnitId: string | null;
  // Whether the user can access every unit, and change statewide contacts. False until loaded.
  isSuper: boolean;
  error: string | null;
  // The units chosen in Profile, or null for all of them. undefined until the stored
  // choice has been read.
  selectedIds: string[] | null | undefined;
  setSelectedIds: (ids: string[] | null) => void;
  reload: () => Promise<void>;
  // Like `reload`, resolving to how many units there are, or null if they couldn't be loaded.
  reloadCount: () => Promise<number | null>;
  // Narrows a feature's own unit list to the chosen units. Null while either is still
  // loading. If none of the chosen units are in the list (say, access was removed),
  // the whole list is returned rather than nothing.
  filterUnits: <T extends { id: string }>(list: T[] | null) => T[] | null;
};

const UnitsContext = createContext<UnitsContextValue | null>(null);

// Which units the user wants to work with, chosen in Profile and remembered on the
// device. Users with access to many units (super users) use it so every feature isn't
// a list of the whole state, and a super user starts with just their primary unit. Cleared
// on sign-out. The units themselves are remembered too, so the apps open without a
// connection.
export function UnitsProvider({ children }: { children: ReactNode }) {
  const { status, getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockUnitsApi : createUnitsApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const db = useSQLiteContext();
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [primaryUnitId, setPrimaryUnitId] = useState<string | null>(null);
  const [isSuper, setIsSuper] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIdsState] = useState<string[] | null | undefined>(undefined);
  // Nothing has been chosen on this device since sign-in, so the first load picks the
  // starting choice.
  const unchosen = useRef(false);

  const setSelectedIds = useCallback((ids: string[] | null) => {
    unchosen.current = false;
    setSelectedIdsState(ids);
    setItem(SELECTION_KEY, JSON.stringify(ids)).catch(() => {});
  }, []);

  // Whether units are showing, loaded or remembered, and who they're for: a load that
  // finishes after signing out is ignored.
  const showing = useRef(false);
  const session = useRef(0);

  const show = useCallback((r: Loaded) => {
    showing.current = r.units.length > 0;
    setUnits(r.units);
    setMemberships(r.memberships);
    setPrimaryUnitId(r.primaryUnitId);
    setIsSuper(r.isSuper);
  }, []);

  const load = useCallback(() => {
    const mine = session.current;
    return api.units().then(
      (r) => {
        if (mine !== session.current) return null;
        setError(null);
        show(r);
        setState(db, { [STORED_KEY]: JSON.stringify(r) }).catch(() => {});
        if (unchosen.current) {
          // A super user can access every unit, so start them on their own.
          const home = r.isSuper ? r.units.find((u) => u.id === r.primaryUnitId) : undefined;
          setSelectedIds(home ? [home.id] : null);
        }
        return r.units.length;
      },
      (e: unknown) => {
        if (mine !== session.current) return null;
        // Without a connection the remembered units do.
        if (!(showing.current && isConnectionError(e)))
          setError(e instanceof Error ? e.message : 'Couldn’t load your units');
        // Show all units meanwhile; a successful reload still picks the starting choice.
        setSelectedIdsState((ids) => (ids === undefined ? null : ids));
        return null;
      },
    );
  }, [api, db, setSelectedIds, show]);

  useEffect(() => {
    if (status === 'signedIn') {
      const mine = session.current;
      // "All units" is stored as null, so a missing key means nothing has been chosen.
      getItem(SELECTION_KEY)
        .then((raw) => {
          if (raw === null) unchosen.current = true;
          else setSelectedIdsState(JSON.parse(raw) as string[] | null);
        })
        .catch(() => setSelectedIdsState(null))
        .then(() => getState(db, STORED_KEY))
        .then((raw) => {
          const stored = raw ? (JSON.parse(raw) as Loaded) : null;
          // Nobody's units are remembered as none: whether to onboard is the server's to say.
          if (stored?.units.length && mine === session.current && !showing.current) show(stored);
        })
        .catch(() => {})
        .then(load);
    } else if (status === 'signedOut') {
      session.current++;
      showing.current = false;
      // The next person to sign in on this device starts afresh.
      deleteItem(SELECTION_KEY)
        .catch(() => {})
        .then(() => {
          setUnits(null);
          setMemberships(null);
          setPrimaryUnitId(null);
          setIsSuper(false);
          setError(null);
          setSelectedIdsState(undefined);
          unchosen.current = false;
        });
    }
  }, [status, db, load, show]);

  const reloadCount = useCallback(async () => {
    setError(null);
    return load();
  }, [load]);
  const reload = useCallback(async () => {
    await reloadCount();
  }, [reloadCount]);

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
    () => ({
      units,
      memberships,
      primaryUnitId,
      isSuper,
      error,
      selectedIds,
      setSelectedIds,
      reload,
      reloadCount,
      filterUnits,
    }),
    [units, memberships, primaryUnitId, isSuper, error, selectedIds, setSelectedIds, reload, reloadCount, filterUnits],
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
