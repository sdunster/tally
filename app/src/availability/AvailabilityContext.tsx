import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockAvailabilityApi } from '@/mocks/availability';
import { useActivateWhenFocused } from '@/tabs/focus';
import { addDays, todaySydney } from '@/tasks/dates';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createAvailabilityApi } from './api';
import { DAYS_SHOWN, myAnswer, upcomingDays, withMyAnswer } from './logic';
import type {
  AvailabilityAnswer,
  AvailabilityApi,
  AvailabilityData,
  AvailabilityEntry,
  AvailabilityLocation,
} from './types';

const SELECTION_KEY = 'tally.availability.location';

type Loaded = { locationId: string; data: AvailabilityData | null; error: string | null };

type AvailabilityContextValue = {
  api: AvailabilityApi;
  locations: AvailabilityLocation[] | null;
  // The unit Availability shows.
  location: AvailabilityLocation | null;
  // The days shown, from today.
  days: string[];
  // The unit's members and their answers for those days, or null until they've loaded.
  data: AvailabilityData | null;
  error: string | null;
  refreshing: boolean;
  select: (locationId: string) => void;
  // Re-read the units and the selected unit's answers.
  refresh: () => Promise<void>;
  // Change part of your answer for a date. It shows at once; rejects if the server refuses it.
  setMine: (date: string, change: Partial<AvailabilityAnswer>) => Promise<void>;
  // Starts loading; called when a screen that shows availability is shown.
  activate: () => void;
};

const AvailabilityContext = createContext<AvailabilityContextValue | null>(null);

// Which unit's availability is shown, remembered between launches, plus the API and that
// unit's members and answers for the days ahead. Shared by the Availability screens.
export function AvailabilityProvider({ children }: { children: ReactNode }) {
  const { getAccessToken, user } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockAvailabilityApi : createAvailabilityApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const { units, primaryUnitId: primaryLocationId, error: locationsError, reload: reloadLocations } = useUnits();
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(units);
  // undefined until the remembered choice has been read.
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [today, setToday] = useState(() => todaySydney());
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);
  // Saves go to the server one at a time, in the order they were made.
  const saves = useRef<Promise<unknown>>(Promise.resolve());
  // How many saves each date still has under way.
  const saving = useRef(new Map<string, number>());

  // Nothing loads until a screen showing availability is shown: see useActivateWhenFocused.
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
  const locationId = location?.id ?? null;

  const load = useCallback(async () => {
    if (!locationId) return;
    const mine = ++request.current;
    // The day may have changed since the last load.
    const from = todaySydney();
    let next: Loaded;
    try {
      next = { locationId, data: await api.load(locationId, from, addDays(from, DAYS_SHOWN - 1)), error: null };
    } catch (e) {
      next = { locationId, data: null, error: e instanceof Error ? e.message : 'Couldn’t load availability' };
    }
    if (mine !== request.current) return;
    setToday(from);
    // Keep showing the old answers if a refetch of the same unit fails.
    setLoaded((prev) => (next.error && prev?.locationId === next.locationId ? { ...prev, error: next.error } : next));
  }, [api, locationId]);

  useEffect(() => {
    if (active) load();
  }, [active, load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([reloadLocations(), load()]);
    setRefreshing(false);
  }, [reloadLocations, load]);

  const current = loaded && loaded.locationId === locationId ? loaded : null;
  const data = current?.data ?? null;
  const error = locationsError ?? current?.error ?? null;
  const days = useMemo(() => upcomingDays(today), [today]);

  const entries = useRef<AvailabilityEntry[]>([]);
  useEffect(() => {
    entries.current = data?.entries ?? [];
  }, [data]);
  const me = useMemo(() => ({ personId: user?.id ?? 'me', name: user?.name ?? 'You' }), [user]);

  const setMine = useCallback(
    (date: string, change: Partial<AvailabilityAnswer>) => {
      if (!locationId) return Promise.resolve();
      const answer = { ...myAnswer(entries.current, date), ...change };
      const replace = (list: AvailabilityEntry[], entry: AvailabilityAnswer & Partial<AvailabilityEntry>) =>
        withMyAnswer(
          list,
          date,
          entry,
          { personId: entry.personId ?? me.personId, name: entry.name ?? me.name },
          entry.updatedAt ?? Math.floor(Date.now() / 1000),
        );
      const show = (entry: AvailabilityAnswer & Partial<AvailabilityEntry>) =>
        setLoaded((prev) =>
          prev?.locationId === locationId && prev.data
            ? { ...prev, data: { ...prev.data, entries: replace(prev.data.entries, entry) } }
            : prev,
        );
      // Later changes made before this one is shown build on it.
      entries.current = replace(entries.current, answer);
      show(answer);
      saving.current.set(date, (saving.current.get(date) ?? 0) + 1);
      const save = saves.current
        .catch(() => {})
        .then(() => api.setMine(locationId, date, answer))
        .then(
          (entry) => {
            const left = (saving.current.get(date) ?? 1) - 1;
            saving.current.set(date, left);
            // The server's copy has your real name and ID; a later save will bring its own.
            if (left === 0) show(entry);
          },
          (e) => {
            saving.current.set(date, (saving.current.get(date) ?? 1) - 1);
            // Show what the server has, not the change it refused.
            load();
            throw e;
          },
        );
      saves.current = save;
      return save;
    },
    [api, locationId, me, load],
  );

  const value = useMemo(
    () => ({ api, locations, location, days, data, error, refreshing, select, refresh, setMine, activate }),
    [api, locations, location, days, data, error, refreshing, select, refresh, setMine, activate],
  );
  return <AvailabilityContext value={value}>{children}</AvailabilityContext>;
}

export function useAvailability() {
  const ctx = use(AvailabilityContext);
  if (!ctx) throw new Error('useAvailability must be used inside AvailabilityProvider');
  useActivateWhenFocused(ctx.activate);
  return ctx;
}
