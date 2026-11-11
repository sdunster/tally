import Constants from 'expo-constants';

import { currentEnvironment } from './environment';

export type AuthConfig = {
  // The chosen environment's site: Tally's API, or a SESLogin site; see environment.ts.
  readonly issuer: string;
  clientId: string;
  scopes: string[];
};

const extra = (Constants.expoConfig?.extra ?? {}) as { auth?: Partial<Omit<AuthConfig, 'issuer'>> };

export const authConfig: AuthConfig = {
  get issuer() {
    return currentEnvironment().issuer;
  },
  clientId: extra.auth?.clientId ?? 'tally',
  scopes: extra.auth?.scopes ?? ['seslogin'],
};

// Dev-only escape hatch so the UI can be exercised without a registered OAuth client.
export const mockAuth = __DEV__ && process.env.EXPO_PUBLIC_MOCK_AUTH === '1';
