import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform, type NativeEventSubscription } from 'react-native';

import { GraphQLRequestError } from '@/api/graphql';
import { deleteItem, getItem, setItem } from '@/auth/storage';

import { formatTime } from './format';
import { cancelEndNotification, notifyStopped, prepareNotifications, scheduleEndNotification } from './notifications';
import type { LocateApi, LocateLocation, LocationShare, SharedPosition } from './types';

// Sends this device's position for the user's location share, from outside React so it
// keeps going whichever screen is open, and in the background where the build allows.
//
// - In a development or store build, position updates come from a background location
//   task (expo-location + expo-task-manager), so sharing carries on with Tally in the
//   background: iOS shows its blue location indicator, Android a "Sharing your
//   location" notification. Only "while using" permission is needed, as the user starts
//   it. Each update sends the position if the interval has passed.
// - Expo Go can't run background tasks, so there it only sends while Tally is open,
//   and sends straight away when Tally comes back to the foreground.
//
// A timer also checks every few seconds while JavaScript is running, so a phone that
// isn't moving (and so gets no updates) still reports in, and the share is ended on
// time. SESLogin refusing an update (NOT_FOUND) means the share ended or was stopped
// elsewhere, and stops it here too.

export const LOCATION_TASK = 'tally.locate.updates';

// The startedAt of the share this device is sending, so a relaunch resumes it (and
// not a share started on another device).
const DEVICE_KEY = 'tally.locate.device';

const TICK_MS = 10_000;
// A fix this much older than the interval is refreshed before sending.
const FIX_TIMEOUT_MS = 20_000;

export type StopReason = 'stopped' | 'ended' | 'elsewhere' | 'signedOut';

export type SharerState = {
  // The user's share while this device is sending it.
  share: LocationShare | null;
  starting: boolean;
  stopping: boolean;
  // Whether sending carries on with Tally in the background.
  background: boolean;
  // When this device last sent a position (Unix seconds).
  lastSentAt: number | null;
  // Why the last send failed, until one succeeds.
  sendError: string | null;
  // How the last share stopped, for the screen to say.
  stopped: { reason: StopReason; at: number } | null;
};

export type StartOptions = { location: LocateLocation; durationMinutes: number; intervalSeconds: number };

let state: SharerState = {
  share: null,
  starting: false,
  stopping: false,
  background: false,
  lastSentAt: null,
  sendError: null,
  stopped: null,
};
const listeners = new Set<() => void>();

let api: LocateApi | null = null;
let latest: Location.LocationObject | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let watcher: Location.LocationSubscription | null = null;
let appState: NativeEventSubscription | null = null;
let usingTask = false;
let ticking = false;

const nowSec = () => Math.floor(Date.now() / 1000);

function set(next: Partial<SharerState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function getSharerState(): SharerState {
  return state;
}

export function subscribeSharer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The API to send through; set by LocateProvider once signed in, and cleared on
// sign-out.
export function configureSharer(next: LocateApi | null) {
  api = next;
}

export function toPosition(fix: Location.LocationObject): SharedPosition {
  const { latitude, longitude, accuracy, altitude, altitudeAccuracy, heading, speed } = fix.coords;
  return {
    latitude,
    longitude,
    accuracy,
    altitude,
    altitudeAccuracy,
    // Phones report "unknown" as a negative number; SESLogin drops those too.
    heading: heading !== null && heading >= 0 ? heading : null,
    speed: speed !== null && speed >= 0 ? speed : null,
    recordedAt: Math.floor(fix.timestamp / 1000),
  };
}

// Whether sharing can carry on with Tally in the background. Expo Go (the "store
// client") can't run background tasks.
export async function canUseBackgroundTask(): Promise<boolean> {
  if (Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return false;
  try {
    return (await TaskManager.isAvailableAsync()) && (await Location.isBackgroundLocationAvailableAsync());
  } catch {
    return false;
  }
}

async function startUpdates(share: LocationShare) {
  const interval = share.intervalSeconds * 1000;
  if (await canUseBackgroundTask()) {
    try {
      await Location.startLocationUpdatesAsync(LOCATION_TASK, {
        accuracy: Location.Accuracy.High,
        // Android delivers a fix about this often; iOS ignores it and keeps the GPS on,
        // so there the interval only changes how often Tally sends.
        timeInterval: interval,
        distanceInterval: 0,
        showsBackgroundLocationIndicator: true,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: 'Sharing your location',
          notificationBody: `With ${share.location.name} until ${formatTime(share.endsAt)}`,
          notificationColor: '#F47B20',
          killServiceOnDestroy: true,
        },
      });
      usingTask = true;
      set({ background: true });
      return;
    } catch {
      // Fall back to sending while Tally is open.
    }
  }
  watcher = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.High, timeInterval: interval, distanceInterval: 0 },
    (fix) => {
      latest = fix;
      void tick();
    },
  );
  set({ background: false });
}

async function stopUpdates() {
  if (timer) clearInterval(timer);
  timer = null;
  appState?.remove();
  appState = null;
  watcher?.remove();
  watcher = null;
  if (usingTask || (Platform.OS !== 'web' && (await isTaskRunning()))) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {});
  }
  usingTask = false;
}

async function isTaskRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    return false;
  }
}

async function begin(share: LocationShare) {
  set({ share, starting: false, lastSentAt: share.updatedAt, sendError: null, stopped: null });
  await startUpdates(share);
  timer = setInterval(() => void tick(), TICK_MS);
  appState = AppState.addEventListener('change', (s) => {
    if (s === 'active') void tick();
  });
}

// A fix no older than the interval: the latest update if it's recent enough, otherwise
// a new one (falling back to the latest if the phone can't get one in time).
async function currentFix(intervalSeconds: number): Promise<Location.LocationObject | null> {
  if (latest && Date.now() - latest.timestamp < intervalSeconds * 1000) return latest;
  try {
    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), FIX_TIMEOUT_MS)),
    ]);
    latest = fresh;
    return fresh;
  } catch {
    return latest;
  }
}

// Send the position if it's due, and end the share once its time is up.
async function tick() {
  const share = state.share;
  if (!share || !api || ticking || state.stopping) return;
  ticking = true;
  try {
    const now = nowSec();
    if (now >= share.endsAt) {
      await finish('ended');
      return;
    }
    // A few seconds' slack, as the timer only checks every TICK_MS.
    if (state.lastSentAt !== null && now - state.lastSentAt < share.intervalSeconds - 5) return;
    const fix = await currentFix(share.intervalSeconds);
    if (!fix || state.share !== share) return;
    const updated = await api.updateLocationShare(toPosition(fix));
    if (state.share === share) set({ share: updated, lastSentAt: nowSec(), sendError: null });
  } catch (e) {
    if (state.share !== share) return;
    if (e instanceof GraphQLRequestError && e.code === 'NOT_FOUND') {
      await finish(nowSec() >= share.endsAt - 5 ? 'ended' : 'elsewhere');
    } else {
      // Most likely no signal; try again next tick. The share fades from the map if
      // this goes on for 7 minutes.
      set({ sendError: e instanceof Error ? e.message : 'Couldn’t send your location' });
    }
  } finally {
    ticking = false;
  }
}

const STOPPED_BODIES: Record<Exclude<StopReason, 'ended'>, (unit: string) => string> = {
  stopped: (unit) => `You stopped sharing with ${unit}.`,
  elsewhere: (unit) => `Sharing with ${unit} was stopped from another device.`,
  signedOut: (unit) => `You signed out of Tally, so sharing with ${unit} stopped.`,
};

async function finish(reason: StopReason) {
  const share = state.share;
  if (!share) return;
  set({ share: null, stopping: false, stopped: { reason, at: nowSec() }, sendError: null, background: false });
  latest = null;
  await stopUpdates();
  await deleteItem(DEVICE_KEY).catch(() => {});
  // A share that ran its course already has its notification scheduled for the end.
  if (reason !== 'ended') await notifyStopped(STOPPED_BODIES[reason](share.location.name));
}

// Start sharing this device's position. Throws if permission is refused or SESLogin
// says no; the state is left as it was.
export async function startSharing({ location, durationMinutes, intervalSeconds }: StartOptions): Promise<void> {
  if (!api || state.share || state.starting) return;
  set({ starting: true, sendError: null, stopped: null });
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Tally needs to use your location to share it. You can allow it in Settings.');
    }
    // Ask now, while Tally is open, so the notification can show when sharing stops.
    await prepareNotifications();
    const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    latest = fix;
    const share = await api.startLocationShare(location.id, durationMinutes, intervalSeconds, toPosition(fix));
    await setItem(DEVICE_KEY, String(share.startedAt)).catch(() => {});
    await scheduleEndNotification(share.endsAt, share.location.name);
    await begin(share);
  } catch (e) {
    set({ starting: false });
    throw e;
  }
}

// Stop sharing now: it disappears from the map straight away. Throws (and keeps
// sharing) if SESLogin can't be reached.
export async function stopSharing(): Promise<void> {
  if (!api || !state.share || state.stopping) return;
  set({ stopping: true });
  try {
    await api.stopLocationShare();
  } catch (e) {
    set({ stopping: false });
    throw e;
  }
  await finish('stopped');
}

// Before signing out: stop the share while there is still a token to do it with.
export async function stopSharingForSignOut(): Promise<void> {
  if (!state.share) return;
  await api?.stopLocationShare().catch(() => {});
  await finish('signedOut');
}

// After signing in or relaunching: carry on with a share this device started that
// still has time left; otherwise make sure nothing is left running.
export async function resumeSharing(): Promise<void> {
  if (!api || state.share || state.starting) return;
  let mine: LocationShare | null;
  try {
    mine = await api.myLocationShare();
  } catch {
    // Offline, say: leave things be, and try again next time.
    return;
  }
  const device = await getItem(DEVICE_KEY).catch(() => null);
  const resumable = mine !== null && mine.active && device === String(mine.startedAt);
  if (mine && resumable && (await Location.getForegroundPermissionsAsync().catch(() => null))?.granted) {
    await scheduleEndNotification(mine.endsAt, mine.location.name);
    await begin(mine);
    void tick();
    return;
  }
  await stopUpdates();
  if (device) await deleteItem(DEVICE_KEY).catch(() => {});
  if (!mine?.active) await cancelEndNotification();
}

// The background task's updates. Defined at startup (see src/locate/task.ts) because
// the OS can deliver them before any screen has rendered.
export function onBackgroundLocations(locations: Location.LocationObject[]) {
  const last = locations[locations.length - 1];
  if (last) latest = last;
  void tick();
}
