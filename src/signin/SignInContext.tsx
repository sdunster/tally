import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockSignInApi } from '@/mocks/signin';
import type { Unit } from '@/units/types';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createSignInApi } from './api';
import type { SignInApi, SignInCategory, SignInPeriod, SignInStatus } from './types';

const SELECTION_KEY = 'tally.signin.location';

// A sign-out in progress, shared by the screens of the flow.
export type SignOutDraft = {
  period: SignInPeriod;
  startTime: number;
  endTime: number;
  category: SignInCategory | null;
};

type Loaded = { locationId: string | null; status: SignInStatus | null | undefined; error: string | null };

type SignInContextValue = {
  api: SignInApi;
  // The units the member can sign in at, home first if it isn't among the units chosen
  // in Profile; null until loaded.
  units: Unit[] | null;
  primaryUnitId: string | null;
  // The unit to sign in at, or null for the primary unit. undefined until the remembered
  // choice has been read (and, if there is one, the units have loaded).
  locationId: string | null | undefined;
  select: (locationId: string) => void;
  // For the chosen unit: undefined until loaded; null when the account has no linked member.
  status: SignInStatus | null | undefined;
  error: string | null;
  refresh: () => Promise<void>;
  // Show a period the server just returned without waiting for a refetch.
  setOpenPeriod: (period: SignInPeriod | null) => void;
  // Every category, fetched once per app session.
  loadCategories: () => Promise<SignInCategory[]>;
  draft: SignOutDraft | null;
  setDraft: (draft: SignOutDraft | null) => void;
};

const SignInContext = createContext<SignInContextValue | null>(null);

// Which unit the member signs in at, remembered between launches; their sign-in status
// there, the category list and the sign-out in progress, plus the API.
export function SignInProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockSignInApi : createSignInApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const { units: allUnits, primaryUnitId, error: unitsError } = useUnits();
  const chosenUnits = useFilteredUnits(allUnits);
  // undefined until the remembered choice has been read; null for the primary unit.
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<SignOutDraft | null>(null);
  const categories = useRef<Promise<SignInCategory[]> | null>(null);
  const request = useRef(0);

  useEffect(() => {
    getItem(SELECTION_KEY)
      .then((id) => setSelected(id))
      .catch(() => setSelected(null));
  }, []);

  const select = useCallback((id: string) => {
    setSelected(id);
    setItem(SELECTION_KEY, id).catch(() => {});
  }, []);

  // A member can always sign in at home, even with it left out of Profile's choice.
  const units = useMemo(() => {
    if (!chosenUnits) return null;
    const home = allUnits?.find((u) => u.id === primaryUnitId);
    return home && !chosenUnits.some((u) => u.id === home.id) ? [home, ...chosenUnits] : chosenUnits;
  }, [allUnits, chosenUnits, primaryUnitId]);

  const locationId = signInLocationId(selected, primaryUnitId, units, unitsError);

  const refresh = useCallback(async () => {
    if (locationId === undefined) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { locationId, status: await api.status(locationId), error: null };
    } catch (e) {
      next = {
        locationId,
        status: undefined,
        error: e instanceof Error ? e.message : 'Couldn’t load your sign-in status',
      };
    }
    if (mine !== request.current) return;
    // Keep showing the old status if a refetch of the same unit fails.
    setLoaded((prev) => (next.error && prev?.locationId === next.locationId ? { ...prev, error: next.error } : next));
  }, [api, locationId]);

  const setOpenPeriod = useCallback((period: SignInPeriod | null) => {
    // A refetch that started before this change would bring back the old state.
    request.current++;
    // Signing out also drops the member's own row from "Who's here".
    setLoaded((l) => {
      const s = l?.status;
      if (!l || !s) return l;
      return {
        ...l,
        status: {
          ...s,
          openPeriod: period,
          whosHere: period ? s.whosHere : s.whosHere.filter((e) => !e.isMe),
        },
      };
    });
  }, []);

  const current = loaded && loaded.locationId === locationId ? loaded : null;
  const status = current?.status;
  const error = current?.error ?? null;

  const loadCategories = useCallback(() => {
    categories.current ??= api.categories().catch((e: unknown) => {
      // Don't cache a failure.
      categories.current = null;
      throw e;
    });
    return categories.current;
  }, [api]);

  const value = useMemo(
    () => ({
      api,
      units,
      primaryUnitId,
      locationId,
      select,
      status,
      error,
      refresh,
      setOpenPeriod,
      loadCategories,
      draft,
      setDraft,
    }),
    [api, units, primaryUnitId, locationId, select, status, error, refresh, setOpenPeriod, loadCategories, draft],
  );
  return <SignInContext value={value}>{children}</SignInContext>;
}

// The remembered unit while it is still one of the member's, else null for home. If the
// units can't load, home is still usable.
function signInLocationId(
  selected: string | null | undefined,
  primaryUnitId: string | null,
  units: Unit[] | null,
  unitsError: string | null,
): string | null | undefined {
  if (selected === undefined) return undefined;
  if (selected === null || selected === primaryUnitId) return null;
  if (units) return units.some((u) => u.id === selected) ? selected : null;
  return unitsError ? null : undefined;
}

export function useSignInContext() {
  const ctx = use(SignInContext);
  if (!ctx) throw new Error('useSignInContext must be used inside SignInProvider');
  return ctx;
}
