// The maths behind the viewer's pinch, pan and double-tap. Images are drawn centred in the
// page and transformed (translate, then scale) about their centre. Every function is a
// worklet so the gestures can call it on the UI thread.

export const MAX_ZOOM = 5;
// Double-tap zooms to this, and the full-size image takes over beyond UPGRADE_SCALE.
export const DOUBLE_TAP_ZOOM = 2.5;
export const UPGRADE_SCALE = 1.15;

export type Size = { width: number; height: number };

// The size a picture of this aspect ratio is drawn at, "contained" in the page.
// Where a photo sits on screen in the viewer, for the transition that zooms it out of the grid.
export function fitRect(page: Size, aspect: number | null) {
  const fit = fitSize(page, aspect);
  return { x: (page.width - fit.width) / 2, y: (page.height - fit.height) / 2, ...fit };
}

export function fitSize(page: Size, aspect: number | null): Size {
  'worklet';
  if (!aspect || !isFinite(aspect) || aspect <= 0) return page;
  const pageAspect = page.width / page.height;
  return aspect > pageAspect
    ? { width: page.width, height: page.width / aspect }
    : { width: page.height * aspect, height: page.height };
}

export function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

// How far from centre the image may be dragged at this scale: its edge stays at the page's.
export function maxTranslation(page: Size, fit: Size, scale: number): { x: number; y: number } {
  'worklet';
  return {
    x: Math.max(0, (fit.width * scale - page.width) / 2),
    y: Math.max(0, (fit.height * scale - page.height) / 2),
  };
}

// The translation that keeps the picture point under (focalX, focalY) (measured from the
// page's centre) fixed while the scale goes from `fromScale` (translated by from) to `toScale`.
export function translateForFocal(
  focal: { x: number; y: number },
  from: { x: number; y: number },
  fromScale: number,
  toScale: number,
): { x: number; y: number } {
  'worklet';
  return {
    x: focal.x - ((focal.x - from.x) / fromScale) * toScale,
    y: focal.y - ((focal.y - from.y) / fromScale) * toScale,
  };
}

// Where a pinch ends up: the scale and the translation, kept inside the image's bounds.
export function pinchTo(
  page: Size,
  fit: Size,
  start: { scale: number; x: number; y: number },
  pinchScale: number,
  focal: { x: number; y: number },
): { scale: number; x: number; y: number } {
  'worklet';
  const scale = clamp(start.scale * pinchScale, 1, MAX_ZOOM);
  const t = translateForFocal(focal, start, start.scale, scale);
  const max = maxTranslation(page, fit, scale);
  return { scale, x: clamp(t.x, -max.x, max.x), y: clamp(t.y, -max.y, max.y) };
}

// Where a double-tap at `point` (from the page's centre) goes: back to fit when already
// zoomed, else in to DOUBLE_TAP_ZOOM around the tap.
export function doubleTapTo(
  page: Size,
  fit: Size,
  current: { scale: number; x: number; y: number },
  point: { x: number; y: number },
): { scale: number; x: number; y: number } {
  'worklet';
  if (current.scale > 1.01) return { scale: 1, x: 0, y: 0 };
  const scale = DOUBLE_TAP_ZOOM;
  const t = translateForFocal(point, current, current.scale, scale);
  const max = maxTranslation(page, fit, scale);
  return { scale, x: clamp(t.x, -max.x, max.x), y: clamp(t.y, -max.y, max.y) };
}

// Whether a vertical drag of the unzoomed picture should close the viewer.
export function shouldDismiss(translationY: number, velocityY: number): boolean {
  'worklet';
  return Math.abs(translationY) > 120 || Math.abs(velocityY) > 1200;
}
