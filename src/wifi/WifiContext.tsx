import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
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
};

const WifiContext = createContext<WifiContextValue | null>(null);

// The WiFi networks from SESLogin, which only gives them to signed-in users. Downloaded
// after sign-in and kept on the device so they show offline; afterwards only the version
// is checked, at launch, when Tally comes back to the foreground and when WiFi opens, and
// the list is downloaded again only when it has changed. Cleared on sign-out.
export function WifiProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { status, getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockWifiApi : createWifiApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [networks, setNetworks] = useState<WifiNetwork[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const version = useRef<string | null>(null);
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

  useEffect(() => {
    if (status === 'signedOut') {
      generation.current++;
      version.current = null;
      clearWifi(db)
        .catch(() => {})
        .then(() => {
          setNetworks(null);
          setError(null);
          setRefreshing(false);
        });
      return;
    }
    if (status !== 'signedIn') return;
    let cancelled = false;
    readWifi(db)
      .catch(() => null)
      .then((stored) => {
        if (cancelled) return;
        if (stored) {
          version.current = stored.version;
          setNetworks(stored.networks);
        }
        refresh();
      });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [status, db, refresh]);

  const value = useMemo(() => ({ networks, error, refreshing, refresh }), [networks, error, refreshing, refresh]);
  return <WifiContext value={value}>{children}</WifiContext>;
}

export function useWifi() {
  const value = use(WifiContext);
  if (!value) throw new Error('useWifi must be used inside WifiProvider');
  return value;
}
