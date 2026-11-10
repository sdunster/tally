import { signInDetail, type SignIn } from '../types';

const signIn: SignIn = {
  id: 's',
  clientName: 'Tally',
  createdAt: 100,
  lastUsedAt: 250,
  refreshExpiresAt: 999,
  isCurrent: false,
};

const format = (s: number) => `day ${s}`;

test('says when another device signed in and was last active', () => {
  expect(signInDetail(signIn, format)).toBe('Signed in day 100 · Last active day 250');
});

test('leaves out last active when it has not been used since signing in', () => {
  expect(signInDetail({ ...signIn, lastUsedAt: null }, format)).toBe('Signed in day 100');
});

test('leaves out last active for this device, which is in use now', () => {
  expect(signInDetail({ ...signIn, isCurrent: true }, format)).toBe('Signed in day 100');
});
