import {
  AuthRequest,
  exchangeCodeAsync,
  makeRedirectUri,
  refreshAsync,
  resolveDiscoveryAsync,
  revokeAsync,
  TokenError,
  TokenResponse,
  type DiscoveryDocument,
} from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { apiConfig } from '@/api/config';
import { createGraphQLRequest } from '@/api/graphql';
import { forgetHike } from '@/hike/store';
import { createJoinApi } from '@/join/api';
import type { OnboardingInstance } from '@/join/types';
import { mockJoinApi } from '@/mocks/join';
import { clearSharedPhotos } from '@/photos/savePhoto';
import { forgetPhotoWarnings } from '@/photos/warnings';
import { unregisterOnSignOut } from '@/push/device';

import { authConfig, mockAuth } from './config';
import {
  currentEnvironment,
  loadEnvironment,
  saveEnvironment,
  saveIsDev,
  savePickerEnabled,
  type Environment,
} from './environment';
import { loadSesLoginTarget, saveSesLoginTarget, type SesLoginTarget } from './seslogintarget';
import { isSimulator } from './simulator';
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
  // The Tally API to sign in to; developers can choose another. Only changes while signed
  // out.
  environment: Environment;
  setEnvironment: (environment: Environment) => Promise<void>;
  // Whether the sign-in screen offers other environments: once a developer has turned the
  // picker on, always on a simulator, and to anyone still on one, so they can get back to prod.
  canPickEnvironment: boolean;
  // Whether the last person to sign in is a developer (`isDev`).
  isDev: boolean;
  // Whether developer options show: for developers, and always on a simulator or emulator.
  devOptions: boolean;
  isSimulator: boolean;
  // Which SESLogin site the Sign in tab uses on prod. Always PROD on a real device unless chosen otherwise, since Local
  // only works on a simulator.
  sesLoginTarget: SesLoginTarget;
  setSesLoginTarget: (target: SesLoginTarget) => Promise<void>;
  // Whether the picker has been turned on from Profile. It stays on, across sign-outs,
  // until turned off again.
  environmentPickerEnabled: boolean;
  setEnvironmentPickerEnabled: (enabled: boolean) => Promise<void>;
  // A current access token for calling the API, refreshed first if it has expired
  // (or always, with `forceRefresh`). Null when signed out.
  getAccessToken: (forceRefresh?: boolean) => Promise<string | null>;
  // The organisations the user can create or join units in, and how far they have got in
  // each. Empty where the server can't be asked.
  onboarding: OnboardingInstance[];
  // Loads `onboarding` again, and the user's name (which a new person's first name changes).
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// The web app's sign-in page (web/src/tally/TallySignIn.tsx), which Tally opens instead
// of the advertised authorization endpoint. It lives beside it on the same site.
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
  // The photo viewers' "don't ask me again" belongs to the member, so the next one is asked,
  // and so does a hike in Hike tracker.
  clearSharedPhotos();
  await Promise.all([deleteItem(TOKENS_KEY), deleteItem(USER_KEY), forgetPhotoWarnings(), forgetHike()]);
}

// The token endpoint refused the refresh token itself (unknown, used, expired or revoked), as
// opposed to a network failure or server error that's worth retrying later.
function isRejectedGrant(e: unknown): boolean {
  return e instanceof TokenError && e.code === 'invalid_grant';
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
      // `member` is null for someone with no person yet (see `onboarding`).
      tallyViewer: { name: string; userEmail: string | null; member: { id: string; firstName: string } | null };
    } | null;
  };
  const viewer = body.data?.tallyViewer;
  if (!viewer) throw new Error('Could not load your member details');
  return {
    id: viewer.member?.id,
    name: viewer.name || 'Member',
    givenName: viewer.member?.firstName || undefined,
    email: viewer.userEmail ?? undefined,
  };
}

// The organisations the user can onboard to: asked separately so a site without
// `onboarding` (SESLogin) doesn't break sign-in. An error means none.
async function loadOnboarding(tokens: TokenResponse): Promise<OnboardingInstance[]> {
  try {
    const request = createGraphQLRequest(async () => tokens.accessToken);
    return await createJoinApi(request).onboarding();
  } catch {
    return [];
  }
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
  const [sesLoginTarget, setSesLoginTargetState] = useState<SesLoginTarget>('PROD');
  const [onboarding, setOnboarding] = useState<OnboardingInstance[]>([]);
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

  // Restore a previous session. An expired access token is refreshed by the first request
  // that needs it (see getAccessToken), so starting without a connection keeps the person
  // signed in, with what's saved on the device.
  useEffect(() => {
    (async () => {
      const restoredEnvironment = await loadEnvironment();
      setEnvironmentState(restoredEnvironment.environment);
      setIsDev(restoredEnvironment.isDev);
      setPickerEnabled(restoredEnvironment.pickerEnabled);
      setSesLoginTargetState(await loadSesLoginTarget(isSimulator));
      try {
        const [rawTokens, rawUser] = await Promise.all([getItem(TOKENS_KEY), getItem(USER_KEY)]);
        // A session for an environment that's gone (a SESLogin site) can't be used.
        if (!rawTokens || !rawUser || restoredEnvironment.retired) {
          if (rawTokens) await clear();
          setStatus('signedOut');
          return;
        }
        const restored = new TokenResponse(JSON.parse(rawTokens));
        setTokens(restored);
        setUser(JSON.parse(rawUser) as User);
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
        setOnboarding(await mockJoinApi.onboarding());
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
      setOnboarding(await loadOnboarding(newTokens));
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
    setOnboarding([]);
    setStatus('signedOut');
    await clear();
    if (mockAuth || !current) return;
    // Stop pushing the last person's notifications to this phone.
    await unregisterOnSignOut(current.accessToken);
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

  const setSesLoginTarget = useCallback(async (target: SesLoginTarget) => {
    setSesLoginTargetState(target);
    await saveSesLoginTarget(target);
  }, []);

  const getAccessToken = useCallback(
    async (forceRefresh = false) => {
      const current = tokensRef.current;
      if (!current) return null;
      if (mockAuth || (!forceRefresh && !current.shouldRefresh())) return current.accessToken;
      // Share one refresh between concurrent callers so a rotated refresh token is only used once.
      refreshing.current ??= (async () => {
        let refreshed: TokenResponse;
        try {
          refreshed = await refreshTokens(current);
        } catch (e) {
          // The server has thrown the session away (revoked from another device, aged out, or
          // killed by refresh-token reuse detection). Nothing will work until the person signs in
          // again, so sign out here rather than leave every screen showing the error.
          if (isRejectedGrant(e) && tokensRef.current === current) {
            setTokens(null);
            setUser(null);
            setOnboarding([]);
            setError('Your session has ended. Please sign in again.');
            setStatus('signedOut');
            await clear();
          }
          throw e;
        }
        if (tokensRef.current === current && userRef.current) {
          // The server has already rotated the refresh token, so hold the new one in memory before saving it: if the
          // save fails, the old one must not be used again (that would end the session as a reused token).
          setTokens(refreshed);
          await persist(refreshed, userRef.current).catch((e: unknown) => {
            console.warn('Could not save refreshed tokens', e);
          });
        }
        return refreshed;
      })().finally(() => {
        refreshing.current = null;
      });
      return (await refreshing.current).accessToken;
    },
    [setTokens, setUser],
  );

  const signedIn = status === 'signedIn';
  useEffect(() => {
    if (!signedIn || mockAuth) return;
    let cancelled = false;
    getAccessToken()
      .then(() => (tokensRef.current ? loadOnboarding(tokensRef.current) : []))
      .then((next) => !cancelled && setOnboarding(next))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [signedIn, getAccessToken]);

  const refreshProfile = useCallback(async () => {
    // Refreshes an expired token first; without a connection the requests below just fail.
    await getAccessToken().catch(() => {});
    const current = tokensRef.current;
    if (!current) return;
    if (mockAuth) {
      setOnboarding(await mockJoinApi.onboarding());
      return;
    }
    // Both are best-effort: what is already shown stays if the server can't be reached.
    const [next, nextOnboarding] = await Promise.all([loadUser(current).catch(() => null), loadOnboarding(current)]);
    setOnboarding(nextOnboarding);
    if (next && userRef.current) {
      const merged = { ...userRef.current, ...next };
      setUser(merged);
      await persist(current, merged).catch(() => {});
    }
  }, [getAccessToken, setUser]);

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
      canPickEnvironment: pickerEnabled || isSimulator || (environment != null && environment.id !== 'prod'),
      isDev,
      devOptions: isDev || isSimulator,
      isSimulator,
      sesLoginTarget,
      setSesLoginTarget,
      environmentPickerEnabled: pickerEnabled,
      setEnvironmentPickerEnabled,
      getAccessToken,
      onboarding,
      refreshProfile,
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
      sesLoginTarget,
      setSesLoginTarget,
      pickerEnabled,
      setEnvironmentPickerEnabled,
      getAccessToken,
      onboarding,
      refreshProfile,
    ],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
