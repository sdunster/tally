import Constants from 'expo-constants';

export type AuthConfig = {
  issuer: string;
  clientId: string;
  scopes: string[];
};

const extra = (Constants.expoConfig?.extra ?? {}) as { auth?: Partial<AuthConfig> };

export const authConfig: AuthConfig = {
  issuer: extra.auth?.issuer ?? 'https://seslogin.com',
  clientId: extra.auth?.clientId ?? 'TALLY_CLIENT_ID',
  scopes: extra.auth?.scopes ?? ['openid', 'profile', 'email'],
};

// Dev-only escape hatch so the UI can be exercised without a registered OAuth client.
export const mockAuth = __DEV__ && process.env.EXPO_PUBLIC_MOCK_AUTH === '1';
