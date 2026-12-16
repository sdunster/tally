import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { SignInProvider, useSignInContext } from '../SignInContext';

const mockAuth = { getAccessToken: jest.fn(), user: { id: 'p1' }, sesLoginTarget: 'PROD' };
jest.mock('@/auth/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('@/auth/storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));
jest.mock('@/units/UnitsContext', () => ({
  useUnits: () => ({ units: [], primaryUnitId: null, error: null }),
  useFilteredUnits: (units: unknown) => units,
}));
let mockFeatures: string[];
jest.mock('@/instance/InstanceFeaturesContext', () => ({
  useInstanceFeatures: () => ({ has: (feature: string) => mockFeatures.includes(feature) }),
}));
const mockUnits = jest.fn(async () => ({ units: [{ id: 's1', name: 'Kiama' }], primaryUnitId: 's1' }));
jest.mock('../api', () => ({ createSignInApi: () => ({ units: mockUnits }) }));

const wrapper = ({ children }: { children: ReactNode }) => <SignInProvider>{children}</SignInProvider>;

it('asks SESLogin for units only once the instance is known to have Sign in', async () => {
  mockFeatures = [];
  const hook = await renderHook(() => useSignInContext(), { wrapper });
  await act(async () => {});
  expect(mockUnits).not.toHaveBeenCalled();

  mockFeatures = ['SIGN_IN'];
  await hook.rerender({});
  await act(async () => {});
  expect(mockUnits).toHaveBeenCalledTimes(1);
  expect(hook.result.current.units).toEqual([{ id: 's1', name: 'Kiama' }]);
});
