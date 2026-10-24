import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockCalendarApi } from '@/mocks/calendar';
import { useFilteredUnits } from '@/units/UnitsContext';

import { createCalendarApi } from './api';
import { effectiveSelection } from './time';
import type { Calendar, CalendarApi, CalendarLocation } from './types';

const SELECTION_KEY = 'tally.calendar.location';
const PICKED_KEY = 'tally.calendar.picked';

type CalendarContextValue = {
  api: CalendarApi;
  locations: CalendarLocation[] | null;
  location: CalendarLocation | null;
  error: string | null;
  select: (locationId: string) => void;
  // Re-read the locations.
  reload: () => Promise<void>;
  // The selected unit's calendars, by name; empty until loaded.
  calendars: Calendar[];
  // The calendars picked to show (calendar ids, and RESERVATIONS), less any deleted.
  // Empty means everything shows.
  picked: string[];
  setPicked: (picked: string[]) => void;
  // Bumped after any change, so open views know to refetch.
  version: number;
  changed: () => void;
};

const CalendarContext = createContext<CalendarContextValue | null>(null);

// Which unit's calendar is showing and which of its calendars are picked, remembered
// between launches, plus the API and the unit's calendars.
export function CalendarProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockCalendarApi : createCalendarApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [allLocations, setLocations] = useState<CalendarLocation[] | null>(null);
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(allLocations);
  // undefined until the remembered unit has been read.
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [calendarsFor, setCalendarsFor] = useState<{ locationId: string; calendars: Calendar[] } | null>(null);
  const [rawPicked, setRawPicked] = useState<string[]>([]);

  const changed = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    getItem(SELECTION_KEY)
      .then((id) => setSelected(id ?? null))
      .catch(() => setSelected(null));
    getItem(PICKED_KEY)
      .then((json) => {
        const parsed: unknown = json ? JSON.parse(json) : [];
        if (Array.isArray(parsed)) setRawPicked(parsed.filter((p): p is string => typeof p === 'string'));
      })
      .catch(() => {});
  }, []);

  const select = useCallback((locationId: string) => {
    setSelected(locationId);
    // Calendars belong to a unit, so a new unit starts with everything showing.
    setRawPicked([]);
    setItem(SELECTION_KEY, locationId).catch(() => {});
    setItem(PICKED_KEY, '[]').catch(() => {});
  }, []);

  const setPicked = useCallback((next: string[]) => {
    setRawPicked(next);
    setItem(PICKED_KEY, JSON.stringify(next)).catch(() => {});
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
  const location =
    locations?.find((l) => l.id === selected) ?? (selected !== undefined ? locations?.[0] : undefined) ?? null;

  const locationId = location?.id;
  useEffect(() => {
    if (!locationId) return;
    let current = true;
    api.calendars(locationId).then(
      (list) => current && setCalendarsFor({ locationId, calendars: list }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [api, locationId, version]);

  const calendars = useMemo(
    () => (calendarsFor && calendarsFor.locationId === locationId ? calendarsFor.calendars : []),
    [calendarsFor, locationId],
  );
  // Until the calendars have loaded, keep the picks as remembered.
  const picked = useMemo(
    () => (calendarsFor?.locationId === locationId ? effectiveSelection(rawPicked, calendars) : rawPicked),
    [calendarsFor, locationId, rawPicked, calendars],
  );

  const value = useMemo(
    () => ({
      api,
      locations,
      location,
      error,
      select,
      reload,
      calendars,
      picked,
      setPicked,
      version,
      changed,
    }),
    [api, locations, location, error, select, reload, calendars, picked, setPicked, version, changed],
  );
  return <CalendarContext value={value}>{children}</CalendarContext>;
}

export function useCalendarContext() {
  const ctx = use(CalendarContext);
  if (!ctx) throw new Error('useCalendarContext must be used inside CalendarProvider');
  return ctx;
}
