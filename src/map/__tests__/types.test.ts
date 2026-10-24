import { MAP_PIN_TYPES, pinTypeInfo } from '../types';

describe('pinTypeInfo', () => {
  it('is null for a plain pin', () => {
    expect(pinTypeInfo(null)).toBeNull();
  });

  it('gives each known type its own icon', () => {
    expect(pinTypeInfo('ACCESS')).toEqual({ value: 'ACCESS', label: 'Access', icon: 'lock-closed' });
    expect(new Set(MAP_PIN_TYPES.map((t) => t.icon)).size).toBe(MAP_PIN_TYPES.length);
  });

  it('falls back for a type this build does not know', () => {
    expect(pinTypeInfo('WATER_POINT')).toEqual({ label: 'Water point', icon: 'flag' });
  });
});
