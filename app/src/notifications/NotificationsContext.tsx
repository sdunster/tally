import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockNotificationsApi } from '@/mocks/notifications';
import { useUnits } from '@/units/UnitsContext';

import { createNotificationsApi } from './api';
import { appendPage, applyMarkAllRead, applyMarkRead, restoreItems } from './logic';
import type { AppNotification, NotificationsApi } from './types';

// How often the badge count is re-read while the app is in the foreground.
export const COUNT_REFRESH_MS = 2 * 60 * 1000;

type NotificationsContextValue = {
  // Null until the first load of the list finishes.
  notifications: AppNotification[] | null;
  unreadCount: number;
  hasMore: boolean;
  error: string | null;
  refreshing: boolean;
  loadingMore: boolean;
  // Re-read the list's first page and the count.
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  markRead: (ids: string[]) => Promise<void>;
  markAllRead: () => Promise<void>;
};

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

const nowSeconds = () => Math.floor(Date.now() / 1000);

// The signed-in user's notifications from the API and the unread count on the Feed's bell
// and in Profile. It sits above every screen, Profile included, so it waits for a sign-in
// and forgets the last person's notifications at sign-out.
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { getAccessToken, status } = useAuth();
  const signedIn = status === 'signedIn';
  // Someone new has no notifications, nor anywhere to show a count, until they're in a unit; the
  // server refuses to count for them before they've given a name. If their units can't be
  // loaded, the apps show, so it tries.
  const { units, error: unitsError } = useUnits();
  const counting = signedIn && (units ? units.length > 0 : unitsError !== null);
  const api: NotificationsApi = useMemo(
    () => (mockAuth ? mockNotificationsApi : createNotificationsApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [notifications, setNotifications] = useState<AppNotification[] | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const itemsRef = useRef<AppNotification[] | null>(null);
  useEffect(() => {
    itemsRef.current = notifications;
  }, [notifications]);
  const loadingMoreRef = useRef(false);
  // Bumped by every list reload, so a slow page of an older list is dropped.
  const generation = useRef(0);

  // Quiet on failure: the badge keeps its last value.
  const refreshCount = useCallback(
    () =>
      api.unreadCount().then(
        (n) => setUnreadCount(n),
        () => {},
      ),
    [api],
  );

  useEffect(() => {
    if (!counting) return;
    refreshCount();
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!timer) timer = setInterval(refreshCount, COUNT_REFRESH_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshCount();
        start();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [refreshCount, counting]);

  // Forgets the last person's notifications at sign-out, while rendering so the next person
  // never sees them, and drops any page still on its way.
  const [wasSignedIn, setWasSignedIn] = useState(signedIn);
  if (wasSignedIn !== signedIn) {
    setWasSignedIn(signedIn);
    if (!signedIn) {
      setNotifications(null);
      setUnreadCount(0);
      setHasMore(false);
      setCursor(null);
      setError(null);
    }
  }
  useEffect(() => {
    if (!signedIn) generation.current++;
  }, [signedIn]);

  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    setRefreshing(true);
    try {
      const [page, count] = await Promise.all([api.list(null), api.unreadCount().catch(() => null)]);
      if (mine !== generation.current) return;
      setNotifications(page.notifications);
      setHasMore(page.hasNextPage);
      setCursor(page.endCursor);
      setError(null);
      if (count !== null) setUnreadCount(count);
    } catch (e) {
      if (mine !== generation.current) return;
      setError(e instanceof Error ? e.message : 'Couldn’t load notifications');
    } finally {
      if (mine === generation.current) setRefreshing(false);
    }
  }, [api]);

  const loadMore = useCallback(async () => {
    if (!hasMore || !cursor || loadingMoreRef.current) return;
    const mine = generation.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await api.list(cursor);
      if (mine !== generation.current) return;
      setNotifications((prev) => appendPage(prev ?? [], page.notifications));
      setHasMore(page.hasNextPage);
      setCursor(page.endCursor);
    } catch {
      // The next scroll to the end tries again.
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [api, hasMore, cursor]);

  const markRead = useCallback(
    async (ids: string[]) => {
      const before = itemsRef.current ?? [];
      const { items, changed } = applyMarkRead(before, ids, nowSeconds());
      const previous = before.filter((n) => ids.includes(n.id) && !n.read);
      if (changed === 0) return;
      setNotifications(items);
      setUnreadCount((n) => Math.max(0, n - changed));
      try {
        setUnreadCount(await api.markRead(ids));
      } catch {
        setNotifications((prev) => (prev ? restoreItems(prev, previous) : prev));
        refreshCount();
      }
    },
    [api, refreshCount],
  );

  const markAllRead = useCallback(async () => {
    const previous = (itemsRef.current ?? []).filter((n) => !n.read);
    setNotifications((prev) => (prev ? applyMarkAllRead(prev, nowSeconds()) : prev));
    setUnreadCount(0);
    try {
      setUnreadCount(await api.markAllRead());
    } catch {
      setNotifications((prev) => (prev ? restoreItems(prev, previous) : prev));
      refreshCount();
    }
  }, [api, refreshCount]);

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      hasMore,
      error,
      refreshing,
      loadingMore,
      refresh,
      loadMore,
      markRead,
      markAllRead,
    }),
    [notifications, unreadCount, hasMore, error, refreshing, loadingMore, refresh, loadMore, markRead, markAllRead],
  );
  return <NotificationsContext value={value}>{children}</NotificationsContext>;
}

export function useNotifications() {
  const ctx = use(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationsProvider');
  return ctx;
}
