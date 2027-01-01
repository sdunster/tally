import * as Location from 'expo-location';

import type { Position } from './types';

// Good enough to find a vehicle by.
export const GOOD_METRES = 50;
const TIMEOUT_MS = 60_000;

// Waits for one position good to 50 m. `onAccuracy` hears how close it is so far. Throws an
// Error fit to show if it isn't allowed or takes longer than a minute; null if cancelled.
export async function goodPosition(
  onAccuracy: (metres: number) => void,
  signal: AbortSignal,
  timeoutMs = TIMEOUT_MS,
): Promise<Position | null> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Tally isn’t allowed to use your location. Turn it on in Settings, or type where you are.');
  }
  if (signal.aborted) return null;
  let watch: Location.LocationSubscription | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Position | null>((resolve, reject) => {
      signal.addEventListener('abort', () => resolve(null));
      timer = setTimeout(
        () =>
          reject(
            new Error(
              `Your phone couldn’t find where it is to within ${GOOD_METRES} m. Try again outside with Precise Location on, or type where you are.`,
            ),
          ),
        timeoutMs,
      );
      Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Highest, timeInterval: 1000, distanceInterval: 0 },
        ({ coords }) => {
          if (coords.accuracy === null) return;
          onAccuracy(coords.accuracy);
          if (coords.accuracy > GOOD_METRES) return;
          resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy });
        },
      ).then((subscription) => {
        watch = subscription;
        // It can have finished before the watch was ready to be removed.
        if (signal.aborted) subscription.remove();
      }, reject);
    });
  } finally {
    clearTimeout(timer);
    watch?.remove();
  }
}
