import { useEffect, useSyncExternalStore } from 'react';

import { deleteItem, getItem, setItem } from '@/auth/storage';

import { EMPTY_RUN, type HikeConfig, type HikeRun, parseConfig, parseRun, PRESET } from './logic';

// Hike tracker keeps everything on the phone: the lap length and targets, and the hike in
// progress (its start and each lap as a timestamp, so closing the app or locking the phone
// loses nothing). It's forgotten on logout, with the rest of the member's things.

const CONFIG_KEY = 'tally.hike.config';
const RUN_KEY = 'tally.hike.run';

type State = { config: HikeConfig; run: HikeRun; loaded: boolean };

let state: State = { config: PRESET, run: EMPTY_RUN, loaded: false };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;
// Bumped on logout, so a read that was already under way can't bring the old hike back.
let generation = 0;

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function load() {
  const at = generation;
  loading ??= Promise.all([getItem(CONFIG_KEY), getItem(RUN_KEY)])
    .then(([config, run]) => {
      if (at === generation) set({ config: parseConfig(config), run: parseRun(run), loaded: true });
    })
    .catch(() => {
      if (at === generation) set({ loaded: true });
    });
  return loading;
}

function persist(key: string, value: unknown) {
  // If it can't be saved, the hike still runs; it just won't survive the app closing.
  setItem(key, JSON.stringify(value)).catch(() => {});
}

export function useHike(): State {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  const { loaded } = snapshot;
  useEffect(() => {
    if (!loaded) load();
  }, [loaded]);
  return snapshot;
}

export function saveConfig(config: HikeConfig) {
  set({ config });
  persist(CONFIG_KEY, config);
}

export function saveRun(run: HikeRun) {
  set({ run });
  persist(RUN_KEY, run);
}

export async function forgetHike(): Promise<void> {
  generation += 1;
  loading = null;
  state = { config: PRESET, run: EMPTY_RUN, loaded: false };
  listeners.forEach((l) => l());
  await Promise.all([deleteItem(CONFIG_KEY).catch(() => {}), deleteItem(RUN_KEY).catch(() => {})]);
}
