import { toPosition } from '../sharer';

// Loading the real module sets a notification handler, which jest-expo's native-module
// mock can't take (its listeners have no `remove`).
jest.mock('../notifications', () => ({
  cancelEndNotification: jest.fn(),
  notifyStopped: jest.fn(),
  prepareNotifications: jest.fn(),
  scheduleEndNotification: jest.fn(),
}));

describe('toPosition', () => {
  it('sends what the phone reported, in seconds', () => {
    expect(
      toPosition({
        timestamp: 1_700_000_000_500,
        coords: {
          latitude: -33.7,
          longitude: 151.1,
          accuracy: 8,
          altitude: 180,
          altitudeAccuracy: 4,
          heading: 90,
          speed: 2,
        },
      }),
    ).toEqual({
      latitude: -33.7,
      longitude: 151.1,
      accuracy: 8,
      altitude: 180,
      altitudeAccuracy: 4,
      heading: 90,
      speed: 2,
      recordedAt: 1_700_000_000,
    });
  });

  it('drops the negative heading and speed phones use for "unknown"', () => {
    const position = toPosition({
      timestamp: 0,
      coords: {
        latitude: 0,
        longitude: 0,
        accuracy: null,
        altitude: null,
        altitudeAccuracy: null,
        heading: -1,
        speed: -1,
      },
    });
    expect(position.heading).toBeNull();
    expect(position.speed).toBeNull();
  });
});
