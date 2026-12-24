/** Positions and colours on the map, as in the app (app/src/map/geo.ts). */

export interface Point {
  readonly latitude: number;
  readonly longitude: number;
}

/** Most of NSW: where to start when a unit has nothing on its map yet. */
export const NSW = { latitude: -32.5, longitude: 147.5, zoom: 6 };

/** The app's colours, so that a layer has the same one there and here. */
const LAYER_COLORS = [
  "#2B6CD4",
  "#2E9E4F",
  "#8E44AD",
  "#D9480F",
  "#15AABF",
  "#C98A00",
  "#AE3EC9",
  "#495057",
];
const NO_LAYER_COLOR = "#F47B20";
export const SHARE_COLOR = "#7048E8";
export const ENDED_SHARE_COLOR = "#6B7280";
export const HERE_COLOR = "#1A73E8";

/** A pin's colour, by its layer's place in the unit's layers as the API lists them. */
export function layerColor(
  layers: readonly { readonly id: string }[],
  layerId: string | null | undefined,
): string {
  const i = layers.findIndex((l) => l.id === layerId);
  return i < 0 ? NO_LAYER_COLOR : LAYER_COLORS[i % LAYER_COLORS.length];
}

/** "-33.70412, 151.09931": five places is about a metre. */
export function positionText({ latitude, longitude }: Point): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

export function directionsUrl({ latitude, longitude }: Point): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
}

/**
 * A place on the map as the API takes it: going around the world again gives longitudes
 * past 180.
 */
export function wrapped({ latitude, longitude }: Point): Point {
  return {
    latitude: Math.min(90, Math.max(-90, latitude)),
    longitude: ((((longitude + 180) % 360) + 360) % 360) - 180,
  };
}
