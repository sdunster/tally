import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockOnCallApi } from '@/mocks/oncall';
import { useOffline } from '@/offline/OfflineContext';
import { useActivateWhenFocused } from '@/tabs/focus';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createOnCallApi } from './api';
import { offlineOnCall } from './offline';
import type { OnCallApi, OnCallLocation, OnCallRole } from './types';

const SELECTION_KEY = 'tally.oncall.location';

type Loaded = { locationId: string; roles: OnCallRole[] | null; error: string | null };

type OnCallContextValue = {
  api: OnCallApi;
  locations: OnCallLocation[] | null;
  // The unit On Call (and the Contacts tab) shows.
  location: OnCallLocation | null;
  // That unit's roles by name, or null until they've loaded.
  roles: OnCallRole[] | null;
  error: string | null;
  refreshing: boolean;
  // Goes up on every change, for screens that fetch a role of their own.
  version: number;
  select: (locationId: string) => void;
  // Re-read the units and the selected unit's roles.
  refresh: () => Promise<void>;
  // Call after any change, so every view refetches.
  changed: () => void;
  // Starts loading the selected unit's roles; called when a screen that shows them is shown.
  activate: () => void;
};

const OnCallContext = createContext<OnCallContextValue | null>(null);

// Which unit's on-call roles are shown, remembered between launches, plus the API and
// that unit's roles. Shared by the On Call screens and the Contacts tab, so a change
// made in one shows in the other.
export function OnCallProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const { reads, restored } = useOffline();
  const api = useMemo(
    () => (mockAuth ? mockOnCallApi : offlineOnCall(createOnCallApi(createGraphQLRequest(getAccessToken)), reads)),
    [getAccessToken, reads],
  );
  const { units, primaryUnitId: primaryLocationId, error: locationsError, reload: reloadLocations } = useUnits();
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(units);
  // undefined until the remembered choice has been read.
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [changes, setVersion] = useState(0);
  // Read again too when the connection comes back.
  const version = changes + restored;
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);

  const changed = useCallback(() => setVersion((v) => v + 1), []);
  // Nothing loads until a screen showing roles is shown: see useActivateWhenFocused.
  const [active, setActive] = useState(false);
  const activate = useCallback(() => setActive(true), []);

  useEffect(() => {
    getItem(SELECTION_KEY)
      .then((id) => setSelected(id))
      .catch(() => setSelected(null));
  }, []);

  const select = useCallback((locationId: string) => {
    setSelected(locationId);
    setItem(SELECTION_KEY, locationId).catch(() => {});
  }, []);

  // The remembered unit, else the linked member's unit, else the first one.
  const location =
    selected === undefined || !locations
      ? null
      : (locations.find((l) => l.id === selected) ??
        locations.find((l) => l.id === primaryLocationId) ??
        locations[0] ??
        null);

  const loadRoles = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { locationId: location.id, roles: await api.roles(location.id), error: null };
    } catch (e) {
      next = { locationId: location.id, roles: null, error: e instanceof Error ? e.message : 'Couldn’t load roles' };
    }
    if (mine !== request.current) return;
    // Keep showing the old roles if a refetch of the same unit fails.
    setLoaded((prev) => (next.error && prev?.locationId === next.locationId ? { ...prev, error: next.error } : next));
  }, [api, location]);

  useEffect(() => {
    if (active) loadRoles();
  }, [active, loadRoles, version]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([reloadLocations(), loadRoles()]);
    setRefreshing(false);
  }, [reloadLocations, loadRoles]);

  const current = loaded && loaded.locationId === location?.id ? loaded : null;
  const roles = current?.roles ?? null;
  const error = locationsError ?? current?.error ?? null;

  const value = useMemo(
    () => ({ api, locations, location, roles, error, refreshing, version, select, refresh, changed, activate }),
    [api, locations, location, roles, error, refreshing, version, select, refresh, changed, activate],
  );
  return <OnCallContext value={value}>{children}</OnCallContext>;
}

export function useOnCall() {
  const ctx = use(OnCallContext);
  if (!ctx) throw new Error('useOnCall must be used inside OnCallProvider');
  useActivateWhenFocused(ctx.activate);
  return ctx;
}

// The on-call API, for changing a role from elsewhere: unlike useOnCall, it doesn't start
// loading the roles.
export function useOnCallApi() {
  const ctx = use(OnCallContext);
  if (!ctx) throw new Error('useOnCallApi must be used inside OnCallProvider');
  return { api: ctx.api, changed: ctx.changed };
}

// The unit On Call shows, for use outside its screens: unlike useOnCall, it doesn't start
// loading the roles.
export function useOnCallLocation() {
  const ctx = use(OnCallContext);
  if (!ctx) throw new Error('useOnCallLocation must be used inside OnCallProvider');
  return ctx.location;
}

// "Since 2:05 pm" today, otherwise e.g. "Since Mon 3 Nov" (with the year when it isn't this one).
export function formatSince(unixSeconds: number, now: Date = new Date()): string {
  const date = new Date(unixSeconds * 1000);
  const tz = 'Australia/Sydney';
  const day = (d: Date) => d.toLocaleDateString('en-AU', { timeZone: tz });
  if (day(date) === day(now)) {
    return `Since ${date.toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}`;
  }
  const sameYear =
    date.toLocaleDateString('en-AU', { timeZone: tz, year: 'numeric' }) ===
    now.toLocaleDateString('en-AU', { timeZone: tz, year: 'numeric' });
  return `Since ${date.toLocaleDateString('en-AU', {
    timeZone: tz,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  })}`;
}
