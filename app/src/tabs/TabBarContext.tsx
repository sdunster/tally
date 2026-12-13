import { router, useSegments, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, useWindowDimensions } from 'react-native';

import { enabledApps, findApp, tabApps, type MiniApp } from '@/apps/registry';
import { useAuth } from '@/auth/AuthContext';
import { HIDE_FEED } from '@/flags';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';

import {
  clearAllUsage,
  clearRestore,
  clearTabBar,
  clearUsage,
  readTabBar,
  writeSlots,
  writeUsage,
  type StoredTabBar,
} from './db';
import { nextSlots, pin, restore, sameSlots, slotCount, visit, type Slot, type Usage } from './slots';

// Automatic slots are only reconsidered at launch and when coming back to the app after
// this long, never while it's in use.
const RECONSIDER_AFTER_MS = 4 * 60 * 60 * 1000;

// How long the tab bar waits for the instance's features before showing without them.
export const FEATURES_WAIT_MS = 2000;

type TabBarContextValue = {
  // The apps after Feed and before More, or null until loaded.
  tabs: MiniApp[] | null;
  slots: Slot[];
  // Opens an app: its tab if it has one, otherwise on top of More.
  openApp: (app: MiniApp) => void;
  // Pins an app into the tab bar. False when every slot is already pinned.
  pinApp: (id: string) => boolean;
  // Takes an app out of the tab bar and forgets how often it was opened, so it doesn't
  // come straight back.
  removeApp: (id: string) => void;
  setSlots: (slots: Slot[]) => void;
  // Every slot automatic, filled with the most used apps. Not applied until setSlots.
  automaticSlots: () => Slot[];
  // The tabs a newly signed-in user starts with. Not applied until setSlots.
  defaultSlots: () => Slot[];
  // Forgets how often every app was opened, so automatic tabs start learning again.
  forgetUsage: () => void;
  // Whether a screen has taken the tab bar's place, like Photos' selection mode.
  tabBarHidden: boolean;
  setTabBarHidden: (hidden: boolean) => void;
};

const TabBarContext = createContext<TabBarContextValue | null>(null);

// Which apps sit in the tab bar after Feed and before More: ones the user pinned, and
// otherwise the ones they open most. Kept on the device and cleared on sign-out.
export function TabBarProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { status } = useAuth();
  const { width } = useWindowDimensions();
  const count = slotCount(Platform.OS, width, !HIDE_FEED);
  const segments = useSegments() as string[];
  const focused = segments[0] === '(tabs)' ? segments[1]?.replace(/^\((.*)\)$/, '$1') : undefined;
  // Apps the instance doesn't turn on can't have a tab; a change here re-fits the slots.
  const { has, loaded, notesRetired } = useInstanceFeatures();
  const eligible = useMemo(() => enabledApps(tabApps, has, notesRetired).map((app) => app.id), [has, notesRetired]);

  const [slots, setSlotsState] = useState<Slot[] | null>(null);
  const [tabBarHidden, setTabBarHidden] = useState(false);
  // The same slots, for callbacks that run outside render.
  const slotsRef = useRef<Slot[] | null>(null);
  // What the device had at sign-in or launch, and the same once the tabs are settled from it.
  const [stored, setStored] = useState<StoredTabBar | null>(null);
  const settled = useRef<StoredTabBar | null>(null);
  // Whether the slots shown are only standing in until the features are known. They aren't
  // saved, as they leave out any app that depends on a feature.
  const provisional = useRef(false);
  const usage = useRef<Usage>({});
  const lastVisit = useRef<Record<string, number>>({});
  const focusedRef = useRef(focused);
  useEffect(() => {
    focusedRef.current = focused;
  }, [focused]);

  const commit = useCallback(
    (next: Slot[]) => {
      if (slotsRef.current && !provisional.current && sameSlots(slotsRef.current, next)) return;
      provisional.current = false;
      slotsRef.current = next;
      setSlotsState(next);
      writeSlots(db, next).catch(() => {});
    },
    [db],
  );

  const reconsider = useCallback(
    (current: Slot[], swap: boolean) =>
      commit(
        nextSlots({
          slots: current,
          count,
          eligible,
          usage: usage.current,
          now: Date.now(),
          keep: focusedRef.current,
          swap,
        }),
      ),
    [commit, count, eligible],
  );

  useEffect(() => {
    if (status === 'signedOut') {
      // The next person to sign in on this device starts with the usual tabs.
      usage.current = {};
      lastVisit.current = {};
      slotsRef.current = null;
      provisional.current = false;
      clearTabBar(db)
        .catch(() => {})
        .then(() => {
          setStored(null);
          setSlotsState(null);
        });
      return;
    }
    if (status !== 'signedIn') return;
    let cancelled = false;
    readTabBar(db)
      .catch(() => ({ slots: [], usage: {}, restore: [] }))
      .then((read) => {
        if (cancelled) return;
        usage.current = read.usage;
        setStored(read);
      });
    return () => {
      cancelled = true;
    };
  }, [status, db]);

  // Settles the tabs once the features are known. Before that, Sign in would look like an
  // app the instance doesn't have, and lose its tab to another for good.
  useEffect(() => {
    if (!stored || settled.current === stored) return;
    if (!loaded) {
      // Signing in with a poor connection: show what there is meanwhile.
      const timer = setTimeout(() => {
        if (slotsRef.current) return;
        provisional.current = true;
        slotsRef.current = nextSlots({
          slots: stored.slots,
          count,
          eligible,
          usage: usage.current,
          now: Date.now(),
          swap: false,
        });
        setSlotsState(slotsRef.current);
      }, FEATURES_WAIT_MS);
      return () => clearTimeout(timer);
    }
    // Anything the user changed meanwhile has been saved, so it's kept.
    let next = slotsRef.current && !provisional.current ? slotsRef.current : stored.slots;
    for (const app of stored.restore) {
      if (!eligible.includes(app)) continue;
      next = restore(next, app, usage.current, Date.now());
      clearRestore(db, app).catch(() => {});
    }
    reconsider(next, true);
    settled.current = stored;
  }, [stored, loaded, count, eligible, db, reconsider]);

  // A narrower or wider window (iPad split view, a resized browser) changes how many
  // slots there are.
  useEffect(() => {
    if (slotsRef.current && !provisional.current) reconsider(slotsRef.current, false);
  }, [count, reconsider]);

  useEffect(() => {
    let backgroundedAt: number | null = null;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') backgroundedAt = Date.now();
      if (state !== 'active' || backgroundedAt === null) return;
      if (Date.now() - backgroundedAt >= RECONSIDER_AFTER_MS && slotsRef.current && !provisional.current) {
        reconsider(slotsRef.current, true);
      }
      backgroundedAt = null;
    });
    return () => sub.remove();
  }, [reconsider]);

  const recordVisit = useCallback(
    (id: string) => {
      const now = Date.now();
      const entry = visit(usage.current[id], lastVisit.current[id], now);
      lastVisit.current[id] = now;
      if (!entry) return;
      usage.current = { ...usage.current, [id]: entry };
      writeUsage(db, id, entry).catch(() => {});
    },
    [db],
  );

  // Switching to an app's tab is a visit.
  useEffect(() => {
    if (focused && eligible.includes(focused)) recordVisit(focused);
  }, [focused, eligible, recordVisit]);

  const openApp = useCallback(
    (app: MiniApp) => {
      if (app.href) {
        router.push(app.href);
      } else if (app.screen && slotsRef.current?.some((slot) => slot.app === app.id)) {
        router.navigate(`/(tabs)/(${app.id})/${app.screen}` as Href);
      } else if (app.screen) {
        router.push(`/(tabs)/(more)/${app.screen}` as Href);
        recordVisit(app.id);
      }
    },
    [recordVisit],
  );

  const pinApp = useCallback(
    (id: string) => {
      const next = slotsRef.current && pin(slotsRef.current, id, usage.current, Date.now());
      if (!next) return false;
      commit(next);
      return true;
    },
    [commit],
  );

  const removeApp = useCallback(
    (id: string) => {
      const rest = { ...usage.current };
      delete rest[id];
      usage.current = rest;
      clearUsage(db, id).catch(() => {});
      if (!slotsRef.current) return;
      const next = nextSlots({
        slots: slotsRef.current.filter((slot) => slot.app !== id),
        count,
        eligible: eligible.filter((app) => app !== id),
        usage: usage.current,
        now: Date.now(),
        swap: false,
      });
      commit(next);
    },
    [commit, count, db, eligible],
  );

  // From the Edit screen. Fitted to the current number of slots, in case that changed while
  // it was open, and dropped if the user signed out meanwhile.
  const setSlots = useCallback(
    (next: Slot[]) => {
      if (!slotsRef.current) return;
      commit(nextSlots({ slots: next, count, eligible, usage: usage.current, now: Date.now(), swap: false }));
    },
    [commit, count, eligible],
  );

  const automaticSlots = useCallback(
    () => nextSlots({ slots: [], count, eligible, usage: usage.current, now: Date.now(), swap: false }),
    [count, eligible],
  );

  const defaultSlots = useCallback(
    () => nextSlots({ slots: [], count, eligible, usage: {}, now: Date.now(), swap: false }),
    [count, eligible],
  );

  const forgetUsage = useCallback(() => {
    usage.current = {};
    lastVisit.current = {};
    clearAllUsage(db).catch(() => {});
  }, [db]);

  const value = useMemo<TabBarContextValue>(
    () => ({
      tabs: slots ? slots.map((slot) => findApp(slot.app)!) : null,
      slots: slots ?? [],
      openApp,
      pinApp,
      removeApp,
      setSlots,
      automaticSlots,
      defaultSlots,
      forgetUsage,
      tabBarHidden,
      setTabBarHidden,
    }),
    [slots, openApp, pinApp, removeApp, setSlots, automaticSlots, defaultSlots, forgetUsage, tabBarHidden],
  );

  return <TabBarContext value={value}>{children}</TabBarContext>;
}

export function useTabBar(): TabBarContextValue {
  const ctx = use(TabBarContext);
  if (!ctx) throw new Error('useTabBar must be used inside TabBarProvider');
  return ctx;
}
