import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { readTabBar, clearRestore, writeSlots, type StoredTabBar } from '../db';
import type { Slot } from '../slots';
import { FEATURES_WAIT_MS, TabBarProvider, useTabBar } from '../TabBarContext';

const mockDb = {};
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-router', () => ({ router: {}, useSegments: () => [] }));
jest.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ status: 'signedIn' }) }));
jest.mock('../db', () => ({
  readTabBar: jest.fn(),
  writeSlots: jest.fn(async () => {}),
  writeUsage: jest.fn(async () => {}),
  clearRestore: jest.fn(async () => {}),
  clearTabBar: jest.fn(async () => {}),
}));

let mockFeatures: string[] | null;
// The real context's `has` only changes with the features.
const mockHas = { known: () => true, unknown: () => false };
jest.mock('@/instance/InstanceFeaturesContext', () => ({
  useInstanceFeatures: () => ({
    has: mockFeatures ? mockHas.known : mockHas.unknown,
    loaded: mockFeatures !== null,
    notesRetired: false,
  }),
}));

const auto = (...apps: string[]): Slot[] => apps.map((app) => ({ app, pinned: false }));
const wrapper = ({ children }: { children: ReactNode }) => <TabBarProvider>{children}</TabBarProvider>;

async function open(stored: Partial<StoredTabBar> = {}) {
  jest.mocked(readTabBar).mockResolvedValue({ slots: [], usage: {}, restore: [], ...stored });
  const hook = await renderHook(() => useTabBar(), { wrapper });
  await act(async () => {});
  const ids = () => hook.result.current.tabs?.map((app) => app.id) ?? null;
  const featuresArrive = async () => {
    mockFeatures = ['SIGN_IN'];
    await hook.rerender({});
  };
  return { ...hook, ids, featuresArrive };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockFeatures = null;
});
afterEach(() => jest.useRealTimers());

describe('TabBarProvider', () => {
  it('waits for the features, so a new user gets Sign in', async () => {
    const { ids, featuresArrive } = await open();
    expect(ids()).toBeNull();
    await featuresArrive();
    expect(ids()?.slice(0, 3)).toEqual(['signin', 'contacts', 'map']);
    expect(writeSlots).toHaveBeenCalledTimes(1);
  });

  it('shows other tabs if the features are slow, without saving them', async () => {
    const { ids, featuresArrive } = await open();
    await act(async () => jest.advanceTimersByTime(FEATURES_WAIT_MS));
    expect(ids()?.slice(0, 2)).toEqual(['contacts', 'map']);
    expect(writeSlots).not.toHaveBeenCalled();
    await featuresArrive();
    expect(ids()?.slice(0, 3)).toEqual(['signin', 'contacts', 'map']);
  });

  it('keeps a stored Sign in tab while the features load', async () => {
    const slots = auto('contacts', 'signin', 'map', 'equipment');
    const { result, featuresArrive } = await open({ slots });
    await act(async () => jest.advanceTimersByTime(FEATURES_WAIT_MS));
    await featuresArrive();
    expect(result.current.slots.slice(0, 4)).toEqual(slots);
  });

  it('puts back a Sign in tab lost to the old behaviour, once', async () => {
    const { ids, featuresArrive } = await open({
      slots: auto('contacts', 'map', 'equipment', 'tasks'),
      restore: ['signin'],
    });
    await featuresArrive();
    expect(ids()).toContain('signin');
    expect(clearRestore).toHaveBeenCalledWith(mockDb, 'signin');
  });

  it('leaves out Sign in when it was removed on purpose', async () => {
    const { ids, featuresArrive } = await open({ slots: auto('contacts', 'map', 'equipment', 'tasks', 'calendar') });
    await featuresArrive();
    expect(ids()).not.toContain('signin');
  });
});
