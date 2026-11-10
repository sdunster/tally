import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { getItem, setItem } from '@/auth/storage';
import { mockPhotosApi } from '@/mocks/photos';
import { useActivateWhenFocused } from '@/tabs/focus';
import { useUploadsApi, type PickedPhoto } from '@/uploads';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { addPhoto, describeFailure } from './addPhoto';
import { createPhotosApi } from './api';
import { remainingAfterPending, type PendingUpload } from './pending';
import { appendPage, insertPhoto } from './time';
import type { Photo, PhotoLocation, PhotosApi } from './types';

const SELECTION_KEY = 'tally.photos.selection';
export const PAGE_SIZE = 60;

type Stream = {
  locationId: string;
  photos: Photo[];
  endCursor: string | null;
  hasNextPage: boolean;
  // How many more photos the unit can add today, as of the last load.
  remaining: number;
  error: string | null;
};

type PhotosContextValue = {
  api: PhotosApi;
  locations: PhotoLocation[] | null;
  location: PhotoLocation | null;
  error: string | null;
  select: (locationId: string) => void;
  reload: () => Promise<void>;
  activate: () => void;
  // The selected unit's stream, newest first; null until the first page has loaded.
  photos: Photo[] | null;
  streamError: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  // How many more photos can be added to the unit today, counting those still being added.
  // Null until known.
  remainingToday: number | null;
  // Photos being added at the selected unit.
  uploads: PendingUpload[];
  addPhotos: (picked: PickedPhoto[]) => void;
  retryUpload: (id: string) => void;
  dismissUpload: (id: string) => void;
  // Hides a photo for everyone and takes it out of the stream.
  hidePhoto: (id: string) => Promise<void>;
};

const PhotosContext = createContext<PhotosContextValue | null>(null);

let nextLocalId = 1;

// Which unit Photos is showing (remembered between launches), its stream and the photos
// being added to it. Adding carries on while the member looks at a photo or another app.
export function PhotosProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockPhotosApi : createPhotosApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const uploadsApi = useUploadsApi();
  const { units, error, reload } = useUnits();
  // Only the units chosen in Profile.
  const locations = useFilteredUnits(units);
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const [stream, setStream] = useState<Stream | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [allUploads, setAllUploads] = useState<PendingUpload[]>([]);
  // Nothing loads until one of the app's screens is shown: see useActivateWhenFocused.
  const [active, setActive] = useState(false);
  const activate = useCallback(() => setActive(true), []);

  useEffect(() => {
    getItem(SELECTION_KEY)
      .then((raw) => setSelectedId(raw ? (JSON.parse(raw) as string) : null))
      .catch(() => setSelectedId(null));
  }, []);

  const select = useCallback((locationId: string) => {
    setSelectedId(locationId);
    setItem(SELECTION_KEY, JSON.stringify(locationId)).catch(() => {});
  }, []);

  // The remembered unit, or the first one if it's gone (or nothing was remembered).
  const location: PhotoLocation | null =
    locations?.find((l) => l.id === selectedId) ?? (selectedId !== undefined ? locations?.[0] : undefined) ?? null;
  const locationId = location?.id ?? null;

  // The newest request wins: switching unit or refreshing while one is in flight.
  const request = useRef(0);

  const loadFirst = useCallback(async () => {
    if (!locationId) return;
    const mine = ++request.current;
    let next: Stream;
    try {
      const page = await api.stream(locationId, PAGE_SIZE);
      next = {
        locationId,
        photos: page.nodes,
        endCursor: page.endCursor,
        hasNextPage: page.hasNextPage,
        remaining: page.uploadsRemainingToday,
        error: null,
      };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Couldn’t load photos';
      if (mine !== request.current) return;
      // Keep showing the old photos if a refetch of the same unit fails.
      setStream((prev) => {
        if (prev && prev.locationId === locationId) return { ...prev, error: message };
        return { locationId, photos: [], endCursor: null, hasNextPage: false, remaining: 0, error: message };
      });
      return;
    }
    if (mine !== request.current) return;
    setStream(next);
  }, [api, locationId]);

  useEffect(() => {
    if (active) loadFirst();
  }, [active, loadFirst]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await loadFirst();
    setRefreshing(false);
  }, [loadFirst]);

  const current = stream && stream.locationId === locationId ? stream : null;
  const currentRef = useRef(current);
  currentRef.current = current;

  const loadMore = useCallback(async () => {
    const s = currentRef.current;
    if (!s || !s.hasNextPage || !s.endCursor || loadingMore) return;
    const mine = request.current;
    setLoadingMore(true);
    try {
      const page = await api.stream(s.locationId, PAGE_SIZE, s.endCursor);
      if (mine !== request.current) return;
      setStream((prev) =>
        prev?.locationId === s.locationId
          ? {
              ...prev,
              photos: appendPage(prev.photos, page.nodes),
              endCursor: page.endCursor,
              hasNextPage: page.hasNextPage,
              remaining: page.uploadsRemainingToday,
              error: null,
            }
          : prev,
      );
    } catch (e) {
      setStream((prev) =>
        prev?.locationId === s.locationId
          ? { ...prev, error: e instanceof Error ? e.message : 'Couldn’t load more photos' }
          : prev,
      );
    } finally {
      setLoadingMore(false);
    }
  }, [api, loadingMore]);

  // Photos being added.
  const uploadsRef = useRef<PendingUpload[]>([]);
  uploadsRef.current = allUploads;
  const patch = useCallback((id: string, changes: Partial<PendingUpload>) => {
    setAllUploads((all) => all.map((u) => (u.id === id ? { ...u, ...changes } : u)));
  }, []);
  // One at a time, in the order they were chosen.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const run = useCallback(
    async (id: string) => {
      const item = uploadsRef.current.find((u) => u.id === id);
      if (!item) return;
      patch(id, { status: 'uploading', progress: 0, error: undefined, retryable: undefined });
      try {
        const photo = await addPhoto({ uploads: uploadsApi, photos: api }, item.locationId, item.picked, {
          assetId: item.assetId,
          onAsset: (assetId) => patch(id, { assetId }),
          onProgress: (progress) => patch(id, { progress }),
          onSaving: () => patch(id, { status: 'saving', progress: 1 }),
        });
        setAllUploads((all) => all.filter((u) => u.id !== id));
        setStream((prev) =>
          prev?.locationId === photo.locationId
            ? { ...prev, photos: insertPhoto(prev.photos, photo), remaining: Math.max(0, prev.remaining - 1) }
            : prev,
        );
      } catch (e) {
        const failure = describeFailure(e);
        patch(id, { status: 'failed', error: failure.message, retryable: failure.retryable });
        // The unit may be out of photos for today: find out how many are really left.
        if (failure.rateLimited) loadFirst();
      }
    },
    [api, uploadsApi, patch, loadFirst],
  );

  const enqueue = useCallback(
    (id: string) => {
      queue.current = queue.current.then(() => run(id));
    },
    [run],
  );

  const addPhotos = useCallback(
    (picked: PickedPhoto[]) => {
      if (!locationId || picked.length === 0) return;
      const items: PendingUpload[] = picked.map((p) => ({
        id: `local-${nextLocalId++}`,
        locationId,
        picked: p,
        status: 'queued',
        progress: 0,
      }));
      // Straight into the ref too, so `run` finds them before the next render.
      uploadsRef.current = [...uploadsRef.current, ...items];
      setAllUploads(uploadsRef.current);
      for (const item of items) enqueue(item.id);
    },
    [locationId, enqueue],
  );

  const retryUpload = useCallback(
    (id: string) => {
      const item = uploadsRef.current.find((u) => u.id === id);
      if (!item || item.status !== 'failed') return;
      patch(id, { status: 'queued', progress: 0, error: undefined });
      uploadsRef.current = uploadsRef.current.map((u) => (u.id === id ? { ...u, status: 'queued' } : u));
      enqueue(id);
    },
    [patch, enqueue],
  );

  const dismissUpload = useCallback((id: string) => {
    setAllUploads((all) => all.filter((u) => u.id !== id));
  }, []);

  const hidePhoto = useCallback(
    async (id: string) => {
      await api.hidePhoto(id);
      setStream((prev) => (prev ? { ...prev, photos: prev.photos.filter((p) => p.id !== id) } : prev));
    },
    [api],
  );

  const uploads = useMemo(() => allUploads.filter((u) => u.locationId === locationId), [allUploads, locationId]);
  const remainingToday = remainingAfterPending(current ? current.remaining : null, uploads);

  const value = useMemo<PhotosContextValue>(
    () => ({
      api,
      locations,
      location,
      error,
      select,
      reload,
      activate,
      photos: current?.photos ?? null,
      streamError: current?.error ?? null,
      hasMore: current?.hasNextPage ?? false,
      loadingMore,
      refreshing,
      refresh,
      loadMore,
      remainingToday,
      uploads,
      addPhotos,
      retryUpload,
      dismissUpload,
      hidePhoto,
    }),
    [
      api,
      locations,
      location,
      error,
      select,
      reload,
      activate,
      current,
      loadingMore,
      refreshing,
      refresh,
      loadMore,
      remainingToday,
      uploads,
      addPhotos,
      retryUpload,
      dismissUpload,
      hidePhoto,
    ],
  );
  return <PhotosContext value={value}>{children}</PhotosContext>;
}

export function usePhotosContext() {
  const ctx = use(PhotosContext);
  if (!ctx) throw new Error('usePhotosContext must be used inside PhotosProvider');
  useActivateWhenFocused(ctx.activate);
  return ctx;
}
