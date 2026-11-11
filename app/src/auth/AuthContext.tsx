import {
  AuthRequest,
  exchangeCodeAsync,
  makeRedirectUri,
  refreshAsync,
  resolveDiscoveryAsync,
  revokeAsync,
  TokenResponse,
  type DiscoveryDocument,
} from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { apiConfig } from '@/api/config';
import { clearSharedPhotos } from '@/photos/savePhoto';
import { forgetPhotoWarnings } from '@/photos/warnings';

import { authConfig, mockAuth } from './config';
import {
  currentEnvironment,
  loadEnvironment,
  saveEnvironment,
  saveIsDev,
  savePickerEnabled,
  type Environment,
} from './environment';
import { deleteItem, getItem, setItem } from './storage';
import type { User } from './user';

WebBrowser.maybeCompleteAuthSession();

const TOKENS_KEY = 'tally.auth.tokens';
const USER_KEY = 'tally.auth.user';

export const redirectUri = makeRedirectUri({ scheme: 'tally', path: 'oauth/callback' });

type Status = 'loading' | 'signedOut' | 'signedIn';

type AuthContextValue = {
  status: Status;
  user: User | null;
  error: string | null;
  busy: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  // The backend to sign in to: Tally's own API, or a SESLogin site for developers. Only
  // changes while signed out.
  environment: Environment;
  setEnvironment: (environment: Environment) => Promise<void>;
  // Whether the sign-in screen offers other environments: once a developer has turned the
  // picker on, and to anyone still on one, so they can get back to prod.
  canPickEnvironment: boolean;
  // Whether the last person to sign in is a developer (`isDev`).
  isDev: boolean;
  // Whether the picker has been turned on from Profile. It stays on, across sign-outs,
  // until turned off again.
  environmentPickerEnabled: boolean;
  setEnvironmentPickerEnabled: (enabled: boolean) => Promise<void>;
  // A current access token for calling the API, refreshed first if it has expired
  // (or always, with `forceRefresh`). Null when signed out.
  getAccessToken: (forceRefresh?: boolean) => Promise<string | null>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// The web app's sign-in page (web/src/tally/TallySignIn.tsx), which Tally opens instead
// of the advertised authorization endpoint. It lives beside it on the same site, on Tally's
// API and on SESLogin (where the advertised one is an admin consent screen that refuses Tally).
const MEMBER_SIGN_IN_PATH = '/tally/sign-in';

function memberSignInEndpoint(authorizationEndpoint: string): string {
  const url = new URL(authorizationEndpoint);
  url.pathname = MEMBER_SIGN_IN_PATH;
  url.search = '';
  return url.toString();
}

// The API publishes OAuth server metadata (RFC 8414) rather than OpenID discovery,
// so try that first and fall back to /.well-known/openid-configuration.
async function fetchDiscovery(issuer: string): Promise<DiscoveryDocument> {
  try {
    const res = await fetch(`${issuer}/.well-known/oauth-authorization-server`);
    if (res.ok) {
      const meta = await res.json();
      if (meta.authorization_endpoint && meta.token_endpoint) {
        return {
          authorizationEndpoint: memberSignInEndpoint(meta.authorization_endpoint),
          tokenEndpoint: meta.token_endpoint,
          revocationEndpoint: meta.revocation_endpoint,
          userInfoEndpoint: meta.userinfo_endpoint,
          endSessionEndpoint: meta.end_session_endpoint,
          registrationEndpoint: meta.registration_endpoint,
        };
      }
    }
  } catch {
    // Fall through to OpenID discovery.
  }
  return resolveDiscoveryAsync(issuer);
}

let discovery: { issuer: string; promise: Promise<DiscoveryDocument> } | null = null;
function getDiscovery() {
  const { issuer } = authConfig;
  if (discovery?.issuer !== issuer) {
    const promise = fetchDiscovery(issuer).catch((e) => {
      if (discovery?.promise === promise) discovery = null;
      throw e;
    });
    discovery = { issuer, promise };
  }
  return discovery.promise;
}

async function persist(tokens: TokenResponse, user: User) {
  // The id_token is only needed at sign-in and can exceed SecureStore's size guidance, so drop it.
  const { idToken: _idToken, ...config } = tokens.getRequestConfig();
  await Promise.all([setItem(TOKENS_KEY, JSON.stringify(config)), setItem(USER_KEY, JSON.stringify(user))]);
}

async function clear() {
  // The photo viewers' "don't ask me again" belongs to the member, so the next one is asked.
  clearSharedPhotos();
  await Promise.all([deleteItem(TOKENS_KEY), deleteItem(USER_KEY), forgetPhotoWarnings()]);
}

async function refreshTokens(tokens: TokenResponse): Promise<TokenResponse> {
  if (!tokens.refreshToken) throw new Error('Session expired');
  const discovery = await getDiscovery();
  const refreshed = await refreshAsync({ clientId: authConfig.clientId, refreshToken: tokens.refreshToken }, discovery);
  // Some servers don't rotate refresh tokens; keep the old one if none was returned.
  refreshed.refreshToken ??= tokens.refreshToken;
  return refreshed;
}

// Who signed in: the API has no userinfo endpoint or id_token, so ask its GraphQL API
// for the person's name and email.
async function loadUser(tokens: TokenResponse): Promise<User> {
  const res = await fetch(apiConfig.graphqlUrl, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokens.accessToken}`,
    },
    body: JSON.stringify({
      query: 'query TallyViewerName { tallyViewer { name userEmail member { id firstName } } }',
    }),
  });
  if (!res.ok) throw new Error(`Request failed (HTTP ${res.status})`);
  const body = (await res.json()) as {
    data?: {
      tallyViewer: { name: string; userEmail: string | null; member: { id: string; firstName: string } };
    } | null;
  };
  const viewer = body.data?.tallyViewer;
  if (!viewer) throw new Error('Could not load your member details');
  return {
    id: viewer.member.id,
    name: viewer.name || 'Member',
    givenName: viewer.member.firstName || undefined,
    email: viewer.userEmail ?? undefined,
  };
}

// Whether the user signed in alongside the member is a developer, or null if the API
// can't say: asked separately so a site without `isDev` yet doesn't break sign-in.
async function loadIsDev(tokens: TokenResponse): Promise<boolean | null> {
  try {
    const res = await fetch(apiConfig.graphqlUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokens.accessToken}`,
      },
      body: JSON.stringify({ query: 'query TallyViewerIsDev { tallyViewer { isDev } }' }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { tallyViewer: { isDev: boolean } | null } | null };
    return body.data?.tallyViewer?.isDev ?? null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUserState] = useState<User | null>(null);
  const [tokens, setTokensState] = useState<TokenResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [environment, setEnvironmentState] = useState<Environment | null>(null);
  const [isDev, setIsDev] = useState(false);
  const [pickerEnabled, setPickerEnabled] = useState(false);
  // Mirrors of the state above for getAccessToken, which must see the latest values
  // (even from children's effects in the same commit) without changing identity.
  const tokensRef = useRef<TokenResponse | null>(null);
  const userRef = useRef<User | null>(null);
  const refreshing = useRef<Promise<TokenResponse> | null>(null);
  const setTokens = useCallback((t: TokenResponse | null) => {
    tokensRef.current = t;
    setTokensState(t);
  }, []);
  const setUser = useCallback((u: User | null) => {
    userRef.current = u;
    setUserState(u);
  }, []);

  // Restore a previous session, refreshing the access token if it has expired.
  useEffect(() => {
    (async () => {
      const restoredEnvironment = await loadEnvironment();
      setEnvironmentState(restoredEnvironment.environment);
      setIsDev(restoredEnvironment.isDev);
      setPickerEnabled(restoredEnvironment.pickerEnabled);
      try {
        const [rawTokens, rawUser] = await Promise.all([getItem(TOKENS_KEY), getItem(USER_KEY)]);
        if (!rawTokens || !rawUser) {
          setStatus('signedOut');
          return;
        }
        let restored = new TokenResponse(JSON.parse(rawTokens));
        const storedUser = JSON.parse(rawUser) as User;
        if (!mockAuth && restored.shouldRefresh()) {
          restored = await refreshTokens(restored);
          await persist(restored, storedUser);
        }
        setTokens(restored);
        setUser(storedUser);
        setStatus('signedIn');
      } catch {
        await clear();
        setStatus('signedOut');
      }
    })();
  }, [setTokens, setUser]);

  const login = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      if (mockAuth) {
        const mockUser: User = { name: 'Alex Morgan', givenName: 'Alex', email: 'alex.morgan@example.com' };
        const mockTokens = new TokenResponse({ accessToken: 'mock', expiresIn: 60 * 60 * 24 * 365 });
        await persist(mockTokens, mockUser);
        setTokens(mockTokens);
        setUser(mockUser);
        setStatus('signedIn');
        return;
      }

      const discovery = await getDiscovery();
      const request = new AuthRequest({
        clientId: authConfig.clientId,
        scopes: authConfig.scopes,
        redirectUri,
        usePKCE: true,
      });
      const result = await request.promptAsync(discovery);
      if (result.type === 'error') {
        throw new Error(result.params.error_description ?? result.error?.message ?? 'Sign-in failed');
      }
      if (result.type !== 'success') return; // Cancelled or dismissed by the user.

      const newTokens = await exchangeCodeAsync(
        {
          clientId: authConfig.clientId,
          code: result.params.code,
          redirectUri,
          extraParams: request.codeVerifier ? { code_verifier: request.codeVerifier } : undefined,
        },
        discovery,
      );
      const [newUser, newIsDev] = await Promise.all([loadUser(newTokens), loadIsDev(newTokens)]);
      if (newIsDev !== null) {
        setIsDev(newIsDev);
        await saveIsDev(newIsDev);
      }
      await persist(newTokens, newUser);
      setTokens(newTokens);
      setUser(newUser);
      setStatus('signedIn');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }, [setTokens, setUser]);

  const logout = useCallback(async () => {
    const current = tokens;
    setTokens(null);
    setUser(null);
    setStatus('signedOut');
    await clear();
    if (mockAuth || !current) return;
    try {
      const discovery = await getDiscovery();
      if (discovery.revocationEndpoint) {
        const token = current.refreshToken ?? current.accessToken;
        await revokeAsync({ clientId: authConfig.clientId, token }, discovery);
      }
    } catch {
      // Best effort: the local session is already gone.
    }
  }, [tokens, setTokens, setUser]);

  const setEnvironment = useCallback(async (next: Environment) => {
    setError(null);
    setEnvironmentState(next);
    await saveEnvironment(next);
  }, []);

  const setEnvironmentPickerEnabled = useCallback(async (enabled: boolean) => {
    setPickerEnabled(enabled);
    await savePickerEnabled(enabled);
  }, []);

  const getAccessToken = useCallback(
    async (forceRefresh = false) => {
      const current = tokensRef.current;
      if (!current) return null;
      if (mockAuth || (!forceRefresh && !current.shouldRefresh())) return current.accessToken;
      // Share one refresh between concurrent callers so a rotated refresh token is only used once.
      refreshing.current ??= (async () => {
        const refreshed = await refreshTokens(current);
        if (tokensRef.current === current && userRef.current) {
          await persist(refreshed, userRef.current);
          setTokens(refreshed);
        }
        return refreshed;
      })().finally(() => {
        refreshing.current = null;
      });
      return (await refreshing.current).accessToken;
    },
    [setTokens],
  );

  const value = useMemo(
    () => ({
      status,
      user,
      error,
      busy,
      login,
      logout,
      environment: environment ?? currentEnvironment(),
      setEnvironment,
      canPickEnvironment: pickerEnabled || (environment != null && environment.id !== 'prod'),
      isDev,
      environmentPickerEnabled: pickerEnabled,
      setEnvironmentPickerEnabled,
      getAccessToken,
    }),
    [
      status,
      user,
      error,
      busy,
      login,
      logout,
      environment,
      setEnvironment,
      isDev,
      pickerEnabled,
      setEnvironmentPickerEnabled,
      getAccessToken,
    ],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
