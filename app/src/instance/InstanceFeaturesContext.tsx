import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { deleteItem, getItem, setItem } from '@/auth/storage';

import { ALL_FEATURES, fetchFeatures, fetchNotesRetired, parseFeatures, type InstanceFeature } from './features';

const STORAGE_KEY = 'tally.instance.features';
const NOTES_RETIRED_KEY = 'tally.notes.retired';

type InstanceFeaturesContextValue = {
  // Whether the user's instance turns this on. False until known, so an app the instance
  // doesn't have never appears and then vanishes.
  has: (feature: InstanceFeature) => boolean;
  // Whether the features are known yet, from the device or the server. Something that
  // undoes a feature's work when it's off (deleting synced data, say) waits for this.
  loaded: boolean;
  // Whether Notes has moved into Documents, so Notes is hidden. Remembered on the device.
  notesRetired: boolean;
};

const InstanceFeaturesContext = createContext<InstanceFeaturesContextValue | null>(null);

// The instance's features, kept on the device so they're known straight away at launch and
// offline, and checked again at sign-in and on returning to the app. Cleared on sign-out.
export function InstanceFeaturesProvider({ children }: { children: ReactNode }) {
  const { status, getAccessToken } = useAuth();
  const [features, setFeatures] = useState<InstanceFeature[] | null>(null);
  const [notesRetired, setNotesRetired] = useState(false);

  const refresh = useCallback(async () => {
    if (mockAuth) {
      setFeatures(ALL_FEATURES);
      return;
    }
    const request = createGraphQLRequest(getAccessToken);
    fetchNotesRetired(request).then((retired) => {
      setNotesRetired(retired);
      setItem(NOTES_RETIRED_KEY, retired ? '1' : '0').catch(() => {});
    });
    try {
      const next = await fetchFeatures(request);
      setFeatures(next);
      setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
    } catch {
      // Keep what's stored; the next refresh tries again.
    }
  }, [getAccessToken]);

  useEffect(() => {
    if (status === 'signedOut') {
      deleteItem(STORAGE_KEY)
        .catch(() => {})
        .then(() => setFeatures(null));
      deleteItem(NOTES_RETIRED_KEY)
        .catch(() => {})
        .then(() => setNotesRetired(false));
      return;
    }
    if (status !== 'signedIn') return;
    let cancelled = false;
    getItem(NOTES_RETIRED_KEY)
      .then((stored) => !cancelled && stored === '1' && setNotesRetired(true))
      .catch(() => {});
    getItem(STORAGE_KEY)
      .then((stored) => {
        if (!cancelled && stored) setFeatures((current) => current ?? parseFeatures(JSON.parse(stored)));
      })
      .catch(() => {})
      .then(() => {
        if (!cancelled) void refresh();
      });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [status, refresh]);

  const value = useMemo<InstanceFeaturesContextValue>(
    () => ({ has: (feature) => features?.includes(feature) ?? false, loaded: features !== null, notesRetired }),
    [features, notesRetired],
  );
  return <InstanceFeaturesContext value={value}>{children}</InstanceFeaturesContext>;
}

export function useInstanceFeatures(): InstanceFeaturesContextValue {
  const ctx = use(InstanceFeaturesContext);
  if (!ctx) throw new Error('useInstanceFeatures must be used inside InstanceFeaturesProvider');
  return ctx;
}
