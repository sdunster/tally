import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';
import { mockSignInApi } from '@/mocks/signin';
import type { Unit } from '@/units/types';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createSignInApi } from './api';
import { createSesLoginToken } from './seslogin';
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
  const { getAccessToken, user, sesLoginTarget } = useAuth();
  // There is no SESLogin session: sign-in goes to SESLogin with a narrow token exchanged for a Tally-signed assertion,
  // and the units are SESLogin's.
  const viaAssertion = !mockAuth;
  const userId = user?.id;
  const api = useMemo(() => {
    if (mockAuth) return mockSignInApi;
    if (!viaAssertion) return createSignInApi(createGraphQLRequest(getAccessToken));
    // Its token is kept in memory only, so a new one starts empty when the session or the person changes.
    const sesLogin = createSesLoginToken(createGraphQLRequest(getAccessToken), sesLoginTarget);
    return createSignInApi(createGraphQLRequest(sesLogin.getAccessToken, sesLogin.graphqlUrl));
    // userId only makes a new token source for a different person; another target means another SESLogin site, so a
    // new source (and, with the API, new units and status).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getAccessToken, viaAssertion, userId, sesLoginTarget]);
  const { units: allUnits, primaryUnitId: tallyPrimaryUnitId, error: tallyUnitsError } = useUnits();
  const tallyUnits = useFilteredUnits(allUnits);
  // Without Sign in there is no SESLogin to ask.
  const enabled = useInstanceFeatures().has('SIGN_IN');
  const sesUnits = useSesLoginUnits(viaAssertion && enabled ? api : null);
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
  const chosenUnits = useMemo(() => {
    if (!tallyUnits) return null;
    const home = allUnits?.find((u) => u.id === tallyPrimaryUnitId);
    return home && !tallyUnits.some((u) => u.id === home.id) ? [home, ...tallyUnits] : tallyUnits;
  }, [allUnits, tallyUnits, tallyPrimaryUnitId]);
  // SESLogin's units skip Profile's choice, which is about Tally's units.
  const units = viaAssertion ? (sesUnits.data?.units ?? null) : chosenUnits;
  const primaryUnitId = viaAssertion ? (sesUnits.data?.primaryUnitId ?? null) : tallyPrimaryUnitId;
  const unitsError = viaAssertion ? sesUnits.error : tallyUnitsError;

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

// SESLogin's units for the member, loaded once per API; `error` when they can't be.
function useSesLoginUnits(api: SignInApi | null) {
  const [state, setState] = useState<{
    api: SignInApi;
    data: Awaited<ReturnType<SignInApi['units']>> | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!api) return;
    let cancelled = false;
    api
      .units()
      .then((data) => !cancelled && setState({ api, data, error: null }))
      .catch(
        (e: unknown) =>
          !cancelled &&
          setState({ api, data: null, error: e instanceof Error ? e.message : 'Couldn’t load your units' }),
      );
    return () => {
      cancelled = true;
    };
  }, [api]);

  // Results for an earlier API (another person's) don't count.
  return state && state.api === api ? state : { data: null, error: null };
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
