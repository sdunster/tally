import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { deleteItem, getItem, setItem } from '@/auth/storage';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';
import { mockWifiApi } from '@/mocks/wifi';

import { createWifiApi } from './api';
import { clearWifi, readWifi, writeWifi } from './db';
import { fromRemote, type WifiNetwork } from './types';

type WifiContextValue = {
  // Null until the stored list is read or the first download finishes.
  networks: WifiNetwork[] | null;
  error: string | null;
  refreshing: boolean;
  // Asks SESLogin whether the list has changed, downloading it only if it has.
  refresh: () => Promise<void>;
  // The same, unless the last check was less than a day ago.
  refreshIfStale: () => Promise<void>;
};

const WifiContext = createContext<WifiContextValue | null>(null);

const CHECKED_KEY = 'tally.wifi.checkedAt';
// The networks rarely change, so the version is checked at most once a day (unless pulled).
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
// Launch (or sign-in) is busy with the requests the first screen needs; the first check
// waits until after them.
const LAUNCH_DELAY_MS = 10 * 1000;

// The WiFi networks from SESLogin, which only gives them to signed-in users. Downloaded
// after sign-in and kept on the device so they show offline; afterwards only the version
// is checked, at most once a day: shortly after launch, when Tally comes back to the
// foreground and when WiFi opens. The list is downloaded again only when it has changed.
// Cleared on sign-out.
export function WifiProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { status, getAccessToken } = useAuth();
  const enabled = useInstanceFeatures().has('WIFI');
  const api = useMemo(
    () => (mockAuth ? mockWifiApi : createWifiApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [networks, setNetworks] = useState<WifiNetwork[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const version = useRef<string | null>(null);
  // When the version was last checked, once read from the device.
  const checkedAt = useRef<Promise<number | null>>(Promise.resolve(null));
  // Bumped on sign-out, so a download that finishes afterwards is dropped.
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const started = generation.current;
    setRefreshing(true);
    try {
      const download = await api.download(version.current);
      if (generation.current !== started) return;
      if (download.networks) {
        const next = fromRemote(download.networks);
        await writeWifi(db, { version: download.version, networks: next }).catch(() => {});
        if (generation.current !== started) return;
        version.current = download.version;
        setNetworks(next);
      }
      const now = Date.now();
      checkedAt.current = Promise.resolve(now);
      setItem(CHECKED_KEY, String(now)).catch(() => {});
      setError(null);
    } catch (e) {
      if (generation.current !== started) return;
      setError(e instanceof Error ? e.message : 'Couldn’t download the WiFi networks.');
      // Nothing stored and nothing downloaded: show the error rather than a spinner.
      setNetworks((current) => current ?? []);
    } finally {
      if (generation.current === started) setRefreshing(false);
    }
  }, [api, db]);

  const refreshIfStale = useCallback(async () => {
    const last = await checkedAt.current;
    // With no list stored there's nothing to show, so check regardless.
    if (last !== null && version.current !== null && Date.now() - last < CHECK_INTERVAL_MS) return;
    await refresh();
  }, [refresh]);

  useEffect(() => {
    if (status === 'signedOut') {
      generation.current++;
      version.current = null;
      checkedAt.current = Promise.resolve(null);
      Promise.all([clearWifi(db), deleteItem(CHECKED_KEY)])
        .catch(() => {})
        .then(() => {
          setNetworks(null);
          setError(null);
          setRefreshing(false);
        });
      return;
    }
    // Nothing to download when the instance doesn't have WiFi.
    if (status !== 'signedIn' || !enabled) return;
    let cancelled = false;
    checkedAt.current = getItem(CHECKED_KEY)
      .then((raw) => (raw ? Number(raw) : null))
      .catch(() => null);
    readWifi(db)
      .catch(() => null)
      .then((stored) => {
        if (cancelled || !stored) return;
        version.current = stored.version;
        setNetworks(stored.networks);
      });
    let waiting = true;
    const timer = setTimeout(() => {
      waiting = false;
      refreshIfStale();
    }, LAUNCH_DELAY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !waiting) refreshIfStale();
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      sub.remove();
    };
  }, [status, enabled, db, refreshIfStale]);

  const value = useMemo(
    () => ({ networks, error, refreshing, refresh, refreshIfStale }),
    [networks, error, refreshing, refresh, refreshIfStale],
  );
  return <WifiContext value={value}>{children}</WifiContext>;
}

export function useWifi() {
  const value = use(WifiContext);
  if (!value) throw new Error('useWifi must be used inside WifiProvider');
  return value;
}
