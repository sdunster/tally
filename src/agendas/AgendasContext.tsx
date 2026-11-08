import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockMeetingsApi } from '@/mocks/agendas';
import { useActivateWhenFocused } from '@/tabs/focus';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createMeetingsApi } from './api';
import { PAST_LIMIT, splitMeetings, startOfDay, type MeetingLists } from './logic';
import type { AgendasLocation, Meeting, MeetingsApi } from './types';

const SELECTION_KEY = 'tally.agendas.location';

type Loaded = { locationId: string; lists: MeetingLists | null; error: string | null };

type AgendasContextValue = {
  api: MeetingsApi;
  locations: AgendasLocation[] | null;
  // The unit Agendas shows.
  location: AgendasLocation | null;
  // That unit's meetings, or null until they've loaded.
  lists: MeetingLists | null;
  error: string | null;
  refreshing: boolean;
  // Goes up on every change, for screens that fetch a meeting of their own.
  version: number;
  select: (locationId: string) => void;
  // Re-read the units and the selected unit's meetings.
  refresh: () => Promise<void>;
  // Call after any change, so every view refetches.
  changed: () => void;
  // Starts loading the selected unit's meetings; called when one of the app's screens is shown.
  activate: () => void;
};

const AgendasContext = createContext<AgendasContextValue | null>(null);

// Which unit's meetings are shown, remembered between launches, plus the API and that
// unit's meetings, split into Upcoming and Past.
export function AgendasProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockMeetingsApi : createMeetingsApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const { units, primaryUnitId, error: unitsError, reload: reloadUnits } = useUnits();
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(units);
  // undefined until the remembered choice has been read.
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [version, setVersion] = useState(0);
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

  // The remembered unit, else the linked member's unit, else the first one.
  const location =
    selected === undefined || !locations
      ? null
      : (locations.find((l) => l.id === selected) ??
        locations.find((l) => l.id === primaryUnitId) ??
        locations[0] ??
        null);

  const loadMeetings = useCallback(async () => {
    if (!location) return;
    const mine = ++request.current;
    const todayStart = startOfDay();
    let next: Loaded;
    try {
      // Upcoming from today on, and the latest of the earlier ones.
      const [upcoming, past] = await Promise.all([
        api.list(location.id, { startsAfter: todayStart, limit: 100 }),
        api.list(location.id, { startsBefore: todayStart, newestFirst: true, limit: PAST_LIMIT }),
      ]);
      const meetings: Meeting[] = [...upcoming, ...past];
      next = { locationId: location.id, lists: splitMeetings(meetings, todayStart), error: null };
    } catch (e) {
      next = {
        locationId: location.id,
        lists: null,
        error: e instanceof Error ? e.message : 'Couldn’t load meetings',
      };
    }
    if (mine !== request.current) return;
    // Keep showing the old meetings if a refetch of the same unit fails.
    setLoaded((prev) => (next.error && prev?.locationId === next.locationId ? { ...prev, error: next.error } : next));
  }, [api, location]);

  useEffect(() => {
    if (active) loadMeetings();
  }, [active, loadMeetings, version]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([reloadUnits(), loadMeetings()]);
    setRefreshing(false);
  }, [reloadUnits, loadMeetings]);

  const current = loaded && loaded.locationId === location?.id ? loaded : null;
  const lists = current?.lists ?? null;
  const error = unitsError ?? current?.error ?? null;

  const value = useMemo(
    () => ({ api, locations, location, lists, error, refreshing, version, select, refresh, changed, activate }),
    [api, locations, location, lists, error, refreshing, version, select, refresh, changed, activate],
  );
  return <AgendasContext value={value}>{children}</AgendasContext>;
}

export function useAgendas() {
  const ctx = use(AgendasContext);
  if (!ctx) throw new Error('useAgendas must be used inside AgendasProvider');
  useActivateWhenFocused(ctx.activate);
  return ctx;
}
