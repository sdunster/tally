import { cameraFor, DEFAULT_CAMERA, formatPosition, layerColor } from '../geo';

describe('cameraFor', () => {
  it('falls back to the default camera with no points', () => {
    expect(cameraFor([])).toEqual(DEFAULT_CAMERA);
  });

  it('centres on the points', () => {
    const camera = cameraFor([
      { latitude: -34, longitude: 150 },
      { latitude: -33, longitude: 151 },
    ]);
    expect(camera.latitude).toBeCloseTo(-33.5);
    expect(camera.longitude).toBeCloseTo(150.5);
  });

  it('zooms in as far as allowed on a single point', () => {
    expect(cameraFor([{ latitude: -33.7, longitude: 151.1 }]).zoom).toBe(15);
  });
});

describe('layerColor', () => {
  it('uses the fallback for pins on no layer, or an unknown one', () => {
    expect(layerColor(['a', 'b'], null, 'accent')).toBe('accent');
    expect(layerColor(['a', 'b'], 'zzz', 'accent')).toBe('accent');
  });

  it('gives each layer its own colour', () => {
    expect(layerColor(['a', 'b'], 'a', 'accent')).not.toBe(layerColor(['a', 'b'], 'b', 'accent'));
  });
});

describe('formatPosition', () => {
  it('rounds to five places', () => {
    expect(formatPosition({ latitude: -33.704123456, longitude: 151.099314 })).toBe('-33.70412, 151.09931');
  });
});
