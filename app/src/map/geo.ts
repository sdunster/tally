import { Platform } from 'react-native';

export type LatLng = { latitude: number; longitude: number };

export type Camera = LatLng & { zoom: number };

// Somewhere sensible to start when a unit has no pins yet: most of NSW.
export const DEFAULT_CAMERA: Camera = { latitude: -32.5, longitude: 147.5, zoom: 5 };

// Pins get these colours by their layer's place in the unit's layer list; pins on no
// layer use the accent colour.
const LAYER_COLORS = ['#2B6CD4', '#2E9E4F', '#8E44AD', '#D9480F', '#15AABF', '#C98A00', '#AE3EC9', '#495057'];

export function layerColor(layerIds: string[], layerId: string | null, fallback: string): string {
  const i = layerId ? layerIds.indexOf(layerId) : -1;
  return i < 0 ? fallback : LAYER_COLORS[i % LAYER_COLORS.length];
}

// A camera that shows every point, a little zoomed out so none sit on the edge.
export function cameraFor(points: LatLng[]): Camera {
  if (points.length === 0) return DEFAULT_CAMERA;
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const span = Math.max(maxLat - minLat, maxLng - minLng) * 1.4;
  // Zoom n shows about 360 / 2^n degrees across.
  const zoom = span > 0 ? Math.log2(360 / span) : 15;
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    zoom: Math.max(3, Math.min(15, zoom)),
  };
}

// "-33.70412, 151.09931": five places is about a metre.
export function formatPosition({ latitude, longitude }: LatLng): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

// A link that opens directions to the point, or to a street address, in the platform's
// maps app.
export function directionsUrl(to: LatLng | string): string {
  const at = typeof to === 'string' ? encodeURIComponent(to) : `${to.latitude},${to.longitude}`;
  return Platform.OS === 'ios'
    ? `https://maps.apple.com/?daddr=${at}`
    : `https://www.google.com/maps/dir/?api=1&destination=${at}`;
}
