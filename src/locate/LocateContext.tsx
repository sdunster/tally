import { createContext, use, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockLocateApi } from '@/mocks/locate';
import { useUnits } from '@/units/UnitsContext';

import { createLocateApi } from './api';
import { configureSharer, getSharerState, resumeSharing, subscribeSharer, type SharerState } from './sharer';
import type { LocateApi, LocateLocation } from './types';

const UNIT_KEY = 'tally.locate.unit';

type LocateContextValue = {
  api: LocateApi;
  // The units the user can share with (those chosen in Profile), or null until loaded.
  locations: LocateLocation[] | null;
  // The unit to share with: the last one picked, else the primary unit, else the first.
  location: LocateLocation | null;
  selectLocation: (id: string) => void;
  sharer: SharerState;
};

const LocateContext = createContext<LocateContextValue | null>(null);

// Locate's API and this device's share. Mounted at the root, above the tabs, because a
// share keeps going (and its state is shown) whichever screen is open.
export function LocateProvider({ children }: { children: ReactNode }) {
  const { status, getAccessToken } = useAuth();
  const { units, primaryUnitId, filterUnits } = useUnits();
  const api = useMemo(
    () => (mockAuth ? mockLocateApi : createLocateApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const sharer = useSyncExternalStore(subscribeSharer, getSharerState);
  const [pickedId, setPickedId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (status !== 'signedIn') {
      configureSharer(null);
      return;
    }
    configureSharer(api);
    resumeSharing().catch(() => {});
  }, [status, api]);

  useEffect(() => {
    getItem(UNIT_KEY)
      .then((id) => setPickedId(id))
      .catch(() => setPickedId(null));
  }, []);

  const locations = useMemo(() => filterUnits(units), [filterUnits, units]);
  const location =
    locations?.find((l) => l.id === pickedId) ??
    locations?.find((l) => l.id === primaryUnitId) ??
    locations?.[0] ??
    null;

  const value = useMemo(
    () => ({
      api,
      locations,
      location,
      selectLocation: (id: string) => {
        setPickedId(id);
        setItem(UNIT_KEY, id).catch(() => {});
      },
      sharer,
    }),
    [api, locations, location, sharer],
  );
  return <LocateContext value={value}>{children}</LocateContext>;
}

export function useLocate() {
  const ctx = use(LocateContext);
  if (!ctx) throw new Error('useLocate must be used inside LocateProvider');
  return ctx;
}
