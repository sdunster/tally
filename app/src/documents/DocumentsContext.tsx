import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockDocumentsApi } from '@/mocks/documents';
import { useOffline } from '@/offline/OfflineContext';
import { useActivateWhenFocused } from '@/tabs/focus';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createDocumentsApi } from './api';
import { offlineDocuments } from './offline';
import type { DocumentFolder, DocumentLocation, DocumentsApi } from './types';

const SELECTION_KEY = 'tally.documents.selection';

const NO_FOLDERS: DocumentFolder[] = [];

type Selection = { locationId: string | null; folderId: string | null };

type DocumentsContextValue = {
  api: DocumentsApi;
  locations: DocumentLocation[] | null;
  folders: DocumentFolder[];
  location: DocumentLocation | null;
  // The selected folder, or null for everything on the unit's list.
  folder: DocumentFolder | null;
  error: string | null;
  select: (locationId: string, folderId: string | null) => void;
  // Re-read the units.
  reload: () => Promise<void>;
  // Bumped after any change, so open views know to refetch.
  version: number;
  changed: () => void;
  // Starts loading the selected unit's folders; called when one of the app's screens is shown.
  activate: () => void;
};

const DocumentsContext = createContext<DocumentsContextValue | null>(null);

// Which unit and folder Documents is showing, remembered between launches, plus the API.
export function DocumentsProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const { reads, restored } = useOffline();
  const api = useMemo(
    () =>
      mockAuth ? mockDocumentsApi : offlineDocuments(createDocumentsApi(createGraphQLRequest(getAccessToken)), reads),
    [getAccessToken, reads],
  );
  const { units, error, reload } = useUnits();
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(units);
  const [loadedFolders, setLoadedFolders] = useState<{ locationId: string; folders: DocumentFolder[] } | null>(null);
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
      .then((raw) => setSelection(raw ? (JSON.parse(raw) as Selection) : { locationId: null, folderId: null }))
      .catch(() => setSelection({ locationId: null, folderId: null }));
  }, []);

  const select = useCallback((locationId: string, folderId: string | null) => {
    const next = { locationId, folderId };
    setSelection(next);
    setItem(SELECTION_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  // The remembered unit, or the first one if it's gone (or nothing was remembered).
  const location = locations?.find((l) => l.id === selection?.locationId) ?? (selection && locations?.[0]) ?? null;

  useEffect(() => {
    if (!location || !active) return;
    let cancelled = false;
    api
      .folders(location.id)
      .catch(() => [])
      .then((l) => !cancelled && setLoadedFolders({ locationId: location.id, folders: l }));
    return () => {
      cancelled = true;
    };
  }, [api, location, active, version]);
  const folders = loadedFolders && loadedFolders.locationId === location?.id ? loadedFolders.folders : NO_FOLDERS;

  const folder =
    (location && selection?.locationId === location.id && folders.find((l) => l.id === selection.folderId)) || null;

  const value = useMemo(
    () => ({ api, locations, folders, location, folder, error, select, reload, version, changed, activate }),
    [api, locations, folders, location, folder, error, select, reload, version, changed, activate],
  );
  return <DocumentsContext value={value}>{children}</DocumentsContext>;
}

export function useDocumentsContext() {
  const ctx = use(DocumentsContext);
  if (!ctx) throw new Error('useDocumentsContext must be used inside DocumentsProvider');
  useActivateWhenFocused(ctx.activate);
  return ctx;
}

// For opening the app from another at a unit and folder, without loading anything until then.
export function useDocumentsSelect() {
  const ctx = use(DocumentsContext);
  if (!ctx) throw new Error('useDocumentsSelect must be used inside DocumentsProvider');
  return ctx.select;
}
