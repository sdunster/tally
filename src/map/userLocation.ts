import { useEffect, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';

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
