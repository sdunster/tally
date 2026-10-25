import type { Unit, UnitsApi } from '@/units/types';

// The units the mock member can access, used with EXPO_PUBLIC_MOCK_AUTH=1. They match
// the units in the other mocks, so choosing them filters Tasks, Notes, On Call, Equipment and the Unit Map.
const units: Unit[] = [
  { id: 'hornsby', name: 'Hornsby Unit' },
  { id: 'ku-ring-gai', name: 'Ku-ring-gai Unit' },
];

const delay = () => new Promise((resolve) => setTimeout(resolve, 200));

export const mockUnitsApi: UnitsApi = {
  async units() {
    await delay();
    return { units, homeUnitId: 'hornsby', isSuper: false };
  },
};
