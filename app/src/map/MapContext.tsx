import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockMapApi } from '@/mocks/map';
import { useOffline } from '@/offline/OfflineContext';
import { useActivateWhenFocused } from '@/tabs/focus';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createMapApi } from './api';
import { offlineMap } from './offline';
import type { MapApi, MapLayer, MapLocation } from './types';

const SELECTION_KEY = 'tally.map.selection';

const NO_LAYERS: MapLayer[] = [];

type Selection = { locationId: string | null; layerId: string | null };

type MapContextValue = {
  api: MapApi;
  locations: MapLocation[] | null;
  layers: MapLayer[];
  location: MapLocation | null;
  // The selected layer, or null for every pin at the location.
  layer: MapLayer | null;
  error: string | null;
  select: (locationId: string, layerId: string | null) => void;
  // Re-read the units.
  reload: () => Promise<void>;
  // Bumped after any change, so open views know to refetch.
  version: number;
  changed: () => void;
  // Starts loading the selected unit's layers; called when one of the app's screens is shown.
  activate: () => void;
};

const MapContext = createContext<MapContextValue | null>(null);

// Which unit and layer the Map is showing, remembered between launches, plus the API.
export function MapProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const { reads, restored } = useOffline();
  const api = useMemo(
    () => (mockAuth ? mockMapApi : offlineMap(createMapApi(createGraphQLRequest(getAccessToken)), reads)),
    [getAccessToken, reads],
  );
  const { units, error, reload } = useUnits();
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(units);
  const [loadedLayers, setLoadedLayers] = useState<{ locationId: string; layers: MapLayer[] } | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [changes, setVersion] = useState(0);
  // Read again too when the connection comes back.
  const version = changes + restored;

  const changed = useCallback(() => setVersion((v) => v + 1), []);
  // Nothing loads until one of the app's screens is shown: see useActivateWhenFocused.
  const [active, setActive] = useState(false);
  const activate = useCallback(() => setActive(true), []);

  useEffect(() => {
    getItem(SELECTION_KEY)
      .then((raw) => setSelection(raw ? (JSON.parse(raw) as Selection) : { locationId: null, layerId: null }))
      .catch(() => setSelection({ locationId: null, layerId: null }));
  }, []);

  const select = useCallback((locationId: string, layerId: string | null) => {
    const next = { locationId, layerId };
    setSelection(next);
    setItem(SELECTION_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  // The remembered unit, or the first one if it's gone (or nothing was remembered).
  const location = locations?.find((l) => l.id === selection?.locationId) ?? (selection && locations?.[0]) ?? null;

  useEffect(() => {
    if (!location || !active) return;
    let cancelled = false;
    api
      .mapLayers(location.id)
      .catch(() => [])
      .then((l) => !cancelled && setLoadedLayers({ locationId: location.id, layers: l }));
    return () => {
      cancelled = true;
    };
  }, [api, location, active, version]);
  const layers = loadedLayers && loadedLayers.locationId === location?.id ? loadedLayers.layers : NO_LAYERS;

  const layer =
    (location && selection?.locationId === location.id && layers.find((l) => l.id === selection.layerId)) || null;

  const value = useMemo(
    () => ({ api, locations, layers, location, layer, error, select, reload, version, changed, activate }),
    [api, locations, layers, location, layer, error, select, reload, version, changed, activate],
  );
  return <MapContext value={value}>{children}</MapContext>;
}

export function useMapContext() {
  const ctx = use(MapContext);
  if (!ctx) throw new Error('useMapContext must be used inside MapProvider');
  useActivateWhenFocused(ctx.activate);
  return ctx;
}

// For opening the app from another at a unit and layer, without loading anything until then.
export function useMapSelect() {
  const ctx = use(MapContext);
  if (!ctx) throw new Error('useMapSelect must be used inside MapProvider');
  return ctx.select;
}
