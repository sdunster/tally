import { fireEvent, render, screen } from '@testing-library/react-native';

import { OfflineData } from '../OfflineData';
import { useOffline, type OfflineStatus } from '../OfflineContext';
import type { ScopeState } from '../types';

jest.mock('../OfflineContext', () => ({ useOffline: jest.fn() }));
const mockDb = {
  getAllAsync: async () => [
    { scope: 'L1', type: 'MEMBER', n: 42 },
    { scope: 'L1', type: 'CHECKLIST', n: 1 },
  ],
};
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

const syncNow = jest.fn();
const unit = (scope: string, name: string, lastSyncedAt: number | null): ScopeState => ({
  scope,
  name,
  types: '',
  cursor: null,
  generation: 1,
  snapshotting: false,
  lastSyncedAt,
});

async function show(fields: Partial<OfflineStatus>, online = true) {
  const at = Date.now();
  const status: OfflineStatus = {
    syncing: false,
    lastSyncedAt: at,
    error: null,
    failed: [],
    current: null,
    scopes: [unit('L1', 'Kiama', at), unit('L2', 'Berry', at)],
    ...fields,
  };
  jest.mocked(useOffline).mockReturnValue({ status, online, version: 1, syncNow } as never);
  await render(<OfflineData />);
  await screen.findByText('42 members, 1 checklist');
}
const button = () => screen.getByRole('button', { name: 'Update Now' });

describe('<OfflineData />', () => {
  beforeEach(() => syncNow.mockClear());

  it('shows what each unit has saved, and updates on request', async () => {
    await show({});
    expect(screen.getByText('Up to date')).toBeOnTheScreen();
    expect(screen.getByText('Kiama')).toBeOnTheScreen();
    expect(screen.getByText('Berry')).toBeOnTheScreen();
    fireEvent.press(button());
    expect(syncNow).toHaveBeenCalledTimes(1);
  });

  it('says which unit failed, and why', async () => {
    await show({ error: 'Server error', failed: ['L2'] });
    // Once for the whole, once for the unit.
    expect(screen.getAllByText('Couldn’t update')).toHaveLength(2);
    expect(screen.getByText('Server error')).toBeOnTheScreen();
  });

  it('can’t update offline, and doesn’t call that a failure', async () => {
    await show({ error: 'Network request failed' }, false);
    expect(screen.getByText('You’re offline')).toBeOnTheScreen();
    expect(screen.queryByText('Network request failed')).toBeNull();
    expect(button()).toBeDisabled();
  });
});
