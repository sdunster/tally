import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';

import type { LatLng } from './geo';

// Where this device is, or null if location is off, not allowed, or takes longer than
// `timeoutMs`. Only asks for permission when `ask` is set; otherwise it uses the position
// only if permission was already given.
export async function userPosition(ask: boolean, timeoutMs = 10_000): Promise<LatLng | null> {
  try {
    const permission = ask
      ? await Location.requestForegroundPermissionsAsync()
      : await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return null;
    // A fix from the last minute is good enough, and quicker than a fresh one.
    const fix =
      (await Location.getLastKnownPositionAsync({ maxAge: 60_000 })) ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
      ]));
    return fix ? { latitude: fix.coords.latitude, longitude: fix.coords.longitude } : null;
  } catch {
    return null;
  }
}

// Whether the map may show the user's own position. On iOS the map asks for permission
// itself the first time it shows; on Android it is asked for here, once, the first
// time a map opens. A refusal just leaves the blue dot off.
export function useUserLocation(): boolean {
  const [granted, setGranted] = useState(Platform.OS === 'ios');
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let cancelled = false;
    PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)
      .then((result) => !cancelled && setGranted(result === PermissionsAndroid.RESULTS.GRANTED))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return granted;
}
