import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockChecklistsApi } from '@/mocks/checklists';
import { useOffline } from '@/offline/OfflineContext';
import { useActivateWhenFocused } from '@/tabs/focus';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createChecklistsApi } from './api';
import { offlineChecklists } from './offline';
import type { Checklist, ChecklistLocation, ChecklistsApi } from './types';

const SELECTION_KEY = 'tally.checklists.location';

type Loaded = { locationId: string; checklists: Checklist[] | null; error: string | null };

type ChecklistsContextValue = {
  api: ChecklistsApi;
  locations: ChecklistLocation[] | null;
  // The unit Checklists shows.
  location: ChecklistLocation | null;
  // That unit's checklists by name, or null until they've loaded.
  checklists: Checklist[] | null;
  error: string | null;
  refreshing: boolean;
  // Goes up on every change, for screens that fetch something of their own.
  version: number;
  select: (locationId: string) => void;
  // Re-read the units and the selected unit's checklists.
  refresh: () => Promise<void>;
  // Call after any change, so every view refetches.
  changed: () => void;
  // Starts loading the selected unit's checklists; called when one of the app's screens is shown.
  activate: () => void;
};

const ChecklistsContext = createContext<ChecklistsContextValue | null>(null);

// Which unit's checklists are shown, remembered between launches, plus the API and that
// unit's checklists.
export function ChecklistsProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const { reads, restored } = useOffline();
  const api = useMemo(
    () =>
      mockAuth
        ? mockChecklistsApi
        : offlineChecklists(createChecklistsApi(createGraphQLRequest(getAccessToken)), reads),
    [getAccessToken, reads],
  );
  const { units, primaryUnitId, error: locationsError, reload: reloadLocations } = useUnits();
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
  // Nothing loads until one of the app's screens is shown: see useActivateWhenFocused.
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

  // The remembered unit, else the member's own unit, else the first one.
  const location =
    selected === undefined || !locations
      ? null
      : (locations.find((l) => l.id === selected) ??
        locations.find((l) => l.id === primaryUnitId) ??
        locations[0] ??
        null);

  const load = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    let next: Loaded;
    try {
      next = { locationId: location.id, checklists: await api.checklists(location.id), error: null };
    } catch (e) {
      next = {
        locationId: location.id,
        checklists: null,
        error: e instanceof Error ? e.message : 'Couldn’t load checklists',
      };
    }
    if (mine !== request.current) return;
    // Keep showing the old checklists if a refetch of the same unit fails.
    setLoaded((prev) => (next.error && prev?.locationId === next.locationId ? { ...prev, error: next.error } : next));
  }, [api, location]);

  useEffect(() => {
    if (active) load();
  }, [active, load, version]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([reloadLocations(), load()]);
    setRefreshing(false);
  }, [reloadLocations, load]);

  const current = loaded && loaded.locationId === location?.id ? loaded : null;
  const checklists = current?.checklists ?? null;
  const error = locationsError ?? current?.error ?? null;

  const value = useMemo(
    () => ({ api, locations, location, checklists, error, refreshing, version, select, refresh, changed, activate }),
    [api, locations, location, checklists, error, refreshing, version, select, refresh, changed, activate],
  );
  return <ChecklistsContext value={value}>{children}</ChecklistsContext>;
}

export function useChecklists() {
  const ctx = use(ChecklistsContext);
  if (!ctx) throw new Error('useChecklists must be used inside ChecklistsProvider');
  useActivateWhenFocused(ctx.activate);
  return ctx;
}
