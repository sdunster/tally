import type { LatLng } from './geo';

// The web preview has no map to put a position on.
export function useUserLocation(): boolean {
  return false;
}

export async function userPosition(_ask: boolean, _timeoutMs?: number): Promise<LatLng | null> {
  return null;
}
