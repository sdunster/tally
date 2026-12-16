import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { NotificationsProvider, useNotifications } from '../NotificationsContext';

const mockAuth = { status: 'signedIn', getAccessToken: jest.fn() };
jest.mock('@/auth/AuthContext', () => ({ useAuth: () => mockAuth }));
let mockUnits: { units: { id: string }[] | null; error: string | null };
jest.mock('@/units/UnitsContext', () => ({ useUnits: () => mockUnits }));
const mockUnreadCount = jest.fn(async () => 3);
jest.mock('../api', () => ({ createNotificationsApi: () => ({ unreadCount: mockUnreadCount }) }));

const wrapper = ({ children }: { children: ReactNode }) => <NotificationsProvider>{children}</NotificationsProvider>;

async function open(units: typeof mockUnits) {
  mockUnits = units;
  const hook = await renderHook(() => useNotifications(), { wrapper });
  await act(async () => {});
  return {
    unread: () => hook.result.current.unreadCount,
    set: async (next: typeof mockUnits) => {
      mockUnits = next;
      await hook.rerender({});
      await act(async () => {});
    },
  };
}

beforeEach(() => {
  mockUnreadCount.mockClear();
});

describe('the unread count', () => {
  it('waits until someone new is in a unit', async () => {
    const { unread, set } = await open({ units: null, error: null });
    await set({ units: [], error: null });
    expect(mockUnreadCount).not.toHaveBeenCalled();

    await set({ units: [{ id: 'u1' }], error: null });
    expect(mockUnreadCount).toHaveBeenCalledTimes(1);
    expect(unread()).toBe(3);
  });

  it('loads when the units can’t be', async () => {
    const { unread } = await open({ units: null, error: 'Couldn’t load your units' });
    expect(unread()).toBe(3);
  });
});
