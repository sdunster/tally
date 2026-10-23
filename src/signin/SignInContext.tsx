import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockSignInApi } from '@/mocks/signin';

import { createSignInApi } from './api';
import type { SignInApi, SignInCategory, SignInPeriod, SignInStatus } from './types';

// A sign-out in progress, shared by the screens of the flow.
export type SignOutDraft = {
  period: SignInPeriod;
  startTime: number;
  endTime: number;
  category: SignInCategory | null;
};

type SignInContextValue = {
  api: SignInApi;
  // undefined until the first load; null when the account has no linked member.
  status: SignInStatus | null | undefined;
  error: string | null;
  refresh: () => Promise<void>;
  // Show a period the server just returned without waiting for a refetch.
  setOpenPeriod: (period: SignInPeriod | null) => void;
  // Every category, fetched once per app session.
  loadCategories: () => Promise<SignInCategory[]>;
  draft: SignOutDraft | null;
  setDraft: (draft: SignOutDraft | null) => void;
};

const SignInContext = createContext<SignInContextValue | null>(null);

// The member's sign-in status, the category list and the sign-out in progress, plus the API.
export function SignInProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockSignInApi : createSignInApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const [status, setStatus] = useState<SignInStatus | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<SignOutDraft | null>(null);
  const categories = useRef<Promise<SignInCategory[]> | null>(null);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++request.current;
    try {
      const next = await api.status();
      if (mine !== request.current) return;
      setStatus(next);
      setError(null);
    } catch (e) {
      if (mine !== request.current) return;
      setError(e instanceof Error ? e.message : 'Couldn’t load your sign-in status');
    }
  }, [api]);

  const setOpenPeriod = useCallback((period: SignInPeriod | null) => {
    // A refetch that started before this change would bring back the old state.
    request.current++;
    // Signing out also drops the member's own row from "Who's here".
    setStatus((s) =>
      s ? { ...s, openPeriod: period, whosHere: period ? s.whosHere : s.whosHere.filter((e) => !e.isMe) } : s,
    );
  }, []);

  const loadCategories = useCallback(() => {
    categories.current ??= api.categories().catch((e: unknown) => {
      // Don't cache a failure.
      categories.current = null;
      throw e;
    });
    return categories.current;
  }, [api]);

  const value = useMemo(
    () => ({ api, status, error, refresh, setOpenPeriod, loadCategories, draft, setDraft }),
    [api, status, error, refresh, setOpenPeriod, loadCategories, draft],
  );
  return <SignInContext value={value}>{children}</SignInContext>;
}

export function useSignInContext() {
  const ctx = use(SignInContext);
  if (!ctx) throw new Error('useSignInContext must be used inside SignInProvider');
  return ctx;
}
