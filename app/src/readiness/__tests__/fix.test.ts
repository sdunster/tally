import * as Location from 'expo-location';

import { goodPosition } from '../fix';

jest.mock('expo-location', () => ({
  Accuracy: { Highest: 5 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  watchPositionAsync: jest.fn(),
}));

const watch = Location.watchPositionAsync as jest.Mock;
const remove = jest.fn();
let report: (accuracy: number) => void;

beforeEach(() => {
  remove.mockClear();
  watch.mockImplementation(async (_options, listener) => {
    report = (accuracy) => listener({ coords: { latitude: -34.6, longitude: 150.8, accuracy } });
    return { remove };
  });
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

it('waits for a position good to 50 m', async () => {
  const heard: number[] = [];
  const found = goodPosition((m) => heard.push(m), new AbortController().signal);
  await settle();
  report(400);
  report(51);
  report(12);
  expect(await found).toEqual({ latitude: -34.6, longitude: 150.8, accuracy: 12 });
  expect(heard).toEqual([400, 51, 12]);
  expect(remove).toHaveBeenCalled();
});

it('gives up in the end, and when cancelled', async () => {
  await expect(goodPosition(() => {}, new AbortController().signal, 5)).rejects.toThrow(/50 m/);
  const controller = new AbortController();
  const found = goodPosition(() => {}, controller.signal);
  await settle();
  controller.abort();
  expect(await found).toBeNull();
  expect(remove).toHaveBeenCalledTimes(2);
});
