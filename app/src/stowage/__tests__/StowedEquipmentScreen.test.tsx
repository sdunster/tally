import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { StowedEquipmentScreen } from '../StowedEquipmentScreen';
import type { StowedItem } from '../types';

const mockApi = { get: jest.fn(), list: jest.fn(), stowedOn: jest.fn() };

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, Stack: { Screen: () => null } }));
jest.mock('@/offline/OfflineNotice', () => ({ OfflineNotice: () => null }));
jest.mock('@/equipment/EquipmentContext', () => ({ useEquipmentContext: () => ({ api: mockApi, version: 0 }) }));
jest.mock('@/components/KeyboardAwareScrollView', () => {
  const { ScrollView } = jest.requireActual('react-native');
  return { renderKeyboardAwareScrollView: (props: object) => <ScrollView {...props} /> };
});

const truck = { id: 'truck', name: 'KMA48', locationId: 'L1', status: 'IN_SERVICE' };
const vortex = { id: 'vortex', name: 'Vortex', locationId: 'L1', status: 'HAS_ISSUE' };
const item = (id: string, name: string, locker: string, equipmentId: string | null = null): StowedItem => ({
  id,
  locationId: 'L1',
  vehicleId: 'truck',
  name,
  category: 'HAND TOOLS',
  notes: '',
  places: [{ locker, shelf: null, quantity: 2 }],
  equipmentId,
  version: 1,
  createdAt: 1,
  updatedAt: 1,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.get.mockResolvedValue(truck);
  mockApi.list.mockResolvedValue([truck, vortex]);
  mockApi.stowedOn.mockResolvedValue([
    item('s1', 'SAW', 'Locker 10'),
    item('s2', 'VORTEX KIT', 'Locker 6', 'vortex'),
    item('s3', 'OLD KIT', 'Locker 6', 'deleted'),
  ]);
});

it('lists what’s stowed by locker, and filters it', async () => {
  await render(<StowedEquipmentScreen id="truck" />);
  expect(await screen.findByText('SAW')).toBeOnTheScreen();
  expect(screen.getAllByRole('header').map((h) => h.props.children)).toEqual(['Locker 6', 'Locker 10']);
  await fireEvent.changeText(screen.getByLabelText('Filter by item or locker'), 'locker 10');
  expect(screen.queryByText('VORTEX KIT')).toBeNull();
  expect(screen.getByText('SAW')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Filter by item or locker'), 'zebra');
  expect(screen.getByText('Nothing here matches “zebra”.')).toBeOnTheScreen();
});

it('shows the status of what’s tracked, which opens its record', async () => {
  await render(<StowedEquipmentScreen id="truck" />);
  await fireEvent.press(await screen.findByText('VORTEX KIT'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/equipment-item', params: { id: 'vortex' } });
  expect(screen.getAllByText('Has an issue')).toHaveLength(1);
  // Its record was deleted, so it's an ordinary item.
  await fireEvent.press(screen.getByText('OLD KIT'));
  expect(router.push).toHaveBeenCalledTimes(1);
});

it('shows the item it was opened for first', async () => {
  await render(<StowedEquipmentScreen id="truck" itemId="s1" />);
  expect(await screen.findAllByText('SAW')).toHaveLength(2);
  expect(screen.getByText('Locker 10  ·  Hand tools')).toBeOnTheScreen();
});

it('says when it can’t load, and tries again', async () => {
  mockApi.get.mockRejectedValueOnce(new Error('No connection'));
  await render(<StowedEquipmentScreen id="truck" />);
  expect(await screen.findByText('No connection')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Try again'));
  expect(await screen.findByText('SAW')).toBeOnTheScreen();
});
