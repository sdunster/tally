import type { Unit, UnitsApi } from '@/units/types';

// The units the mock member can access, used with EXPO_PUBLIC_MOCK_AUTH=1. They match
// the units in the other mocks, so choosing them filters Tasks, Notes, On Call, Equipment and the Unit Map.
export const mockUnits: Unit[] = [
  { id: 'hornsby', name: 'Hornsby Unit' },
  { id: 'ku-ring-gai', name: 'Ku-ring-gai Unit' },
];

export const HOME_UNIT_ID = 'hornsby';

const delay = () => new Promise((resolve) => setTimeout(resolve, 200));

export const mockUnitsApi: UnitsApi = {
  async units() {
    await delay();
    return { units: mockUnits, homeUnitId: HOME_UNIT_ID, isSuper: false };
  },
};
