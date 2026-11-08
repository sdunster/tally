import {
  clamp,
  DOUBLE_TAP_ZOOM,
  doubleTapTo,
  fitRect,
  fitSize,
  MAX_ZOOM,
  maxTranslation,
  pinchTo,
  shouldDismiss,
  translateForFocal,
} from '../zoom';

const page = { width: 400, height: 800 };

describe('fitSize', () => {
  it('contains a landscape picture by width and a portrait one by height', () => {
    expect(fitSize(page, 2)).toEqual({ width: 400, height: 200 });
    expect(fitSize(page, 0.25)).toEqual({ width: 200, height: 800 });
  });

  it('fills the page when the shape is unknown', () => {
    expect(fitSize(page, null)).toEqual(page);
  });
});

describe('maxTranslation', () => {
  it('lets the zoomed edge reach the page edge but no further', () => {
    const fit = fitSize(page, 2); // 400 x 200
    expect(maxTranslation(page, fit, 1)).toEqual({ x: 0, y: 0 });
    // 3x: 1200 x 600 in a 400 x 800 page: it only overflows sideways.
    expect(maxTranslation(page, fit, 3)).toEqual({ x: 400, y: 0 });
  });
});

describe('translateForFocal', () => {
  it('keeps the point under the fingers fixed', () => {
    const focal = { x: 100, y: -50 };
    const t = translateForFocal(focal, { x: 0, y: 0 }, 1, 2);
    // The picture point under the focus is (100, -50) at 1x; at 2x it must still be there.
    expect(focal.x - t.x).toBeCloseTo(100 * 2);
    expect(focal.y - t.y).toBeCloseTo(-50 * 2);
  });
});

describe('pinchTo', () => {
  const fit = page;
  const start = { scale: 1, x: 0, y: 0 };

  it('zooms about the focus', () => {
    const r = pinchTo(page, fit, start, 2, { x: 100, y: 0 });
    expect(r.scale).toBe(2);
    expect(r.x).toBe(-100);
  });

  it('never goes below fit or above the maximum', () => {
    expect(pinchTo(page, fit, start, 0.4, { x: 0, y: 0 }).scale).toBe(1);
    expect(pinchTo(page, fit, start, 50, { x: 0, y: 0 }).scale).toBe(MAX_ZOOM);
  });

  it('keeps the picture covering the page', () => {
    const r = pinchTo(page, fit, start, 2, { x: 200, y: 400 });
    expect(r.x).toBe(-200);
    expect(r.y).toBe(-400);
    expect(Math.abs(r.x)).toBeLessThanOrEqual(maxTranslation(page, fit, 2).x);
  });
});

describe('doubleTapTo', () => {
  it('zooms in around the tap when fitted', () => {
    const r = doubleTapTo(page, page, { scale: 1, x: 0, y: 0 }, { x: 100, y: 0 });
    expect(r.scale).toBe(DOUBLE_TAP_ZOOM);
    expect(r.x).toBeCloseTo(-150);
    expect(r.y).toBe(0);
  });

  it('zooms back out when already zoomed', () => {
    expect(doubleTapTo(page, page, { scale: 3, x: 40, y: 10 }, { x: 0, y: 0 })).toEqual({ scale: 1, x: 0, y: 0 });
  });
});

describe('shouldDismiss / clamp', () => {
  it('closes on a long or fast vertical drag', () => {
    expect(shouldDismiss(30, 100)).toBe(false);
    expect(shouldDismiss(-150, 0)).toBe(true);
    expect(shouldDismiss(20, 1500)).toBe(true);
  });

  it('clamps', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
  });
});

describe('fitRect', () => {
  const page = { width: 400, height: 800 };

  it('centres the picture on the page', () => {
    expect(fitRect(page, 2)).toEqual({ x: 0, y: 300, width: 400, height: 200 });
  });

  it('is the whole page when the shape is unknown', () => {
    expect(fitRect(page, null)).toEqual({ x: 0, y: 0, width: 400, height: 800 });
  });
});
