import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockNotesApi } from '@/mocks/notes';
import { useFilteredUnits } from '@/units/UnitsContext';

import { createNotesApi } from './api';
import type { NoteFolder, NoteLocation, NotesApi } from './types';

const SELECTION_KEY = 'tally.notes.selection';

const NO_FOLDERS: NoteFolder[] = [];

type Selection = { locationId: string | null; folderId: string | null };

type NotesContextValue = {
  api: NotesApi;
  locations: NoteLocation[] | null;
  folders: NoteFolder[];
  location: NoteLocation | null;
  // The selected folder, or null for every note at the location.
  folder: NoteFolder | null;
  error: string | null;
  select: (locationId: string, folderId: string | null) => void;
  // Re-read the locations and the selected location's folders.
  reload: () => Promise<void>;
  // Bumped after any change, so open views know to refetch.
  version: number;
  changed: () => void;
};

const NotesContext = createContext<NotesContextValue | null>(null);

// Which unit and folder Notes is showing, remembered between launches, plus the API.
export function NotesProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockNotesApi : createNotesApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [allLocations, setLocations] = useState<NoteLocation[] | null>(null);
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(allLocations);
  const [loadedFolders, setLoadedFolders] = useState<{ locationId: string; folders: NoteFolder[] } | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const changed = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    getItem(SELECTION_KEY)
      .then((raw) => setSelection(raw ? (JSON.parse(raw) as Selection) : { locationId: null, folderId: null }))
      .catch(() => setSelection({ locationId: null, folderId: null }));
  }, []);

  const select = useCallback((locationId: string, folderId: string | null) => {
    const next = { locationId, folderId };
    setSelection(next);
    setItem(SELECTION_KEY, JSON.stringify(next)).catch(() => {});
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
  const location = locations?.find((l) => l.id === selection?.locationId) ?? (selection && locations?.[0]) ?? null;

  useEffect(() => {
    if (!location) return;
    let cancelled = false;
    api
      .noteFolders(location.id)
      .catch(() => [])
      .then((l) => !cancelled && setLoadedFolders({ locationId: location.id, folders: l }));
    return () => {
      cancelled = true;
    };
  }, [api, location, version]);
  const folders = loadedFolders && loadedFolders.locationId === location?.id ? loadedFolders.folders : NO_FOLDERS;

  const folder =
    (location && selection?.locationId === location.id && folders.find((l) => l.id === selection.folderId)) || null;

  const value = useMemo(
    () => ({ api, locations, folders, location, folder, error, select, reload, version, changed }),
    [api, locations, folders, location, folder, error, select, reload, version, changed],
  );
  return <NotesContext value={value}>{children}</NotesContext>;
}

export function useNotesContext() {
  const ctx = use(NotesContext);
  if (!ctx) throw new Error('useNotesContext must be used inside NotesProvider');
  return ctx;
}
