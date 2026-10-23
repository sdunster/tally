import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockReservationsApi } from '@/mocks/reservations';
import { useFilteredUnits } from '@/units/UnitsContext';

import { createReservationsApi } from './api';
import type { ReservationLocation, ReservationsApi } from './types';

const SELECTION_KEY = 'tally.reservations.location';

type ReservationsContextValue = {
  api: ReservationsApi;
  locations: ReservationLocation[] | null;
  location: ReservationLocation | null;
  error: string | null;
  select: (locationId: string) => void;
  // Re-read the locations.
  reload: () => Promise<void>;
  // Bumped after any change, so open views know to refetch.
  version: number;
  changed: () => void;
};

const ReservationsContext = createContext<ReservationsContextValue | null>(null);

// Which unit's reservations are showing, remembered between launches, plus the API.
export function ReservationsProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockReservationsApi : createReservationsApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [allLocations, setLocations] = useState<ReservationLocation[] | null>(null);
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(allLocations);
  // undefined until the remembered unit has been read.
  const [selected, setSelected] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const changed = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    getItem(SELECTION_KEY)
      .then((id) => setSelected(id ?? null))
      .catch(() => setSelected(null));
  }, []);

  const select = useCallback((locationId: string) => {
    setSelected(locationId);
    setItem(SELECTION_KEY, locationId).catch(() => {});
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

  const value = useMemo(
    () => ({ api, locations, location, error, select, reload, version, changed }),
    [api, locations, location, error, select, reload, version, changed],
  );
  return <ReservationsContext value={value}>{children}</ReservationsContext>;
}

export function useReservationsContext() {
  const ctx = use(ReservationsContext);
  if (!ctx) throw new Error('useReservationsContext must be used inside ReservationsProvider');
  return ctx;
}
