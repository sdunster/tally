import { act, renderHook, waitFor } from '@testing-library/react-native';
import { TokenError, TokenResponse } from 'expo-auth-session';

import { AuthProvider, useAuth } from '../AuthContext';
import { deleteItem, getItem } from '../storage';

jest.mock('../storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(async () => {}),
  deleteItem: jest.fn(async () => {}),
}));

// Native modules AuthContext's imports reach, which nothing here uses.
jest.mock('@/photos/savePhoto', () => ({ clearSharedPhotos: jest.fn() }));
jest.mock('@/push/device', () => ({ unregisterOnSignOut: jest.fn(async () => {}) }));
jest.mock('@/hike/store', () => ({ forgetHike: jest.fn(async () => {}) }));
jest.mock('@/photos/warnings', () => ({ forgetPhotoWarnings: jest.fn(async () => {}) }));

const mockRefresh = jest.fn();
jest.mock('expo-auth-session', () => ({
  ...jest.requireActual('expo-auth-session'),
  makeRedirectUri: () => 'tally://oauth/callback',
  refreshAsync: (...args: unknown[]) => mockRefresh(...args),
}));

// A session whose access token ran out an hour after it was issued.
const EXPIRED = new TokenResponse({ accessToken: 'old', refreshToken: 'r', expiresIn: 3600, issuedAt: 1000 });

describe('restoring a session', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getItem as jest.Mock).mockImplementation(async (key: string) => {
      if (key === 'tally.auth.tokens') return JSON.stringify(EXPIRED.getRequestConfig());
      if (key === 'tally.auth.user') return JSON.stringify({ id: 'p1', name: 'Sam Lee' });
      return null;
    });
    // Discovery answers; what the token endpoint does is up to each test.
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ authorization_endpoint: 'https://t.test/a', token_endpoint: 'https://t.test/t' }),
    })) as never;
  });

  it('stays signed in when an expired token can’t be refreshed without a connection', async () => {
    mockRefresh.mockRejectedValue(new TypeError('Network request failed'));
    const { result } = await renderHook(() => useAuth(), { wrapper: AuthProvider });
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    await act(async () => {
      await expect(result.current.getAccessToken()).rejects.toThrow('Network request failed');
    });
    expect(result.current.status).toBe('signedIn');
    expect(result.current.user?.name).toBe('Sam Lee');
    expect(deleteItem).not.toHaveBeenCalledWith('tally.auth.tokens');
  });

  it('signs out when the server has ended the session', async () => {
    mockRefresh.mockRejectedValue(new TokenError({ error: 'invalid_grant' }));
    const { result } = await renderHook(() => useAuth(), { wrapper: AuthProvider });
    await waitFor(() => expect(result.current.status).toBe('signedOut'));
    expect(result.current.error).toContain('sign in again');
    expect(deleteItem).toHaveBeenCalledWith('tally.auth.tokens');
  });
});
