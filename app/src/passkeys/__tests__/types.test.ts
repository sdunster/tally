import { passkeyDetail, type Passkey } from '../types';

const passkey: Passkey = {
  id: 'p',
  name: 'Phone',
  createdAt: 100,
  lastUsedAt: null,
  signsInToSeslogin: false,
};

const format = (s: number) => `day ${s}`;

test('says when a passkey was added and that it has never been used', () => {
  expect(passkeyDetail(passkey, format)).toBe('Added day 100 · Never used');
});

test('says when a passkey was last used', () => {
  expect(passkeyDetail({ ...passkey, lastUsedAt: 250 }, format)).toBe('Added day 100 · Last used day 250');
});
