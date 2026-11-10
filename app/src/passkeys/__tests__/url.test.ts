import { addPasskeyUrl } from '../types';

test('opens the add-passkey page on the sign-in site, with the ticket in the fragment', () => {
  expect(addPasskeyUrl('https://test.seslogin.com', 'abc_123')).toBe('https://test.seslogin.com/tally/passkey#abc_123');
});
