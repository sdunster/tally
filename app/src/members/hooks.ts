import { useCallback, useEffect, useMemo, useState } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockMembersApi } from '@/mocks/members';

import { createMembersApi } from './api';
import type { Member, MembersApi } from './types';

export function useMembersApi(): MembersApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockMembersApi : createMembersApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}

// The last list fetched for each unit, so a picker opened again shows it at once while
// it is fetched afresh.
const lastMembers = new Map<string, Member[]>();

// Everyone in a unit, fetched from the server while `enabled`, afresh each time it turns
// on. `members` is null until there is a list to show (the last one fetched for the unit
// shows meanwhile); `error` is set when the latest fetch failed.
export function useUnitMembers(locationId: string | null, enabled = true) {
  const api = useMembersApi();
  // Bumped each time `enabled` turns on, so every opening of a picker fetches again.
  const [session, setSession] = useState(0);
  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (enabled !== wasEnabled) {
    setWasEnabled(enabled);
    if (enabled) setSession((n) => n + 1);
  }
  const [attempt, setAttempt] = useState(0);
  const key = `${locationId}|${session}|${attempt}`;
  const [result, setResult] = useState<{ key: string; members?: Member[]; error?: string } | null>(null);

  useEffect(() => {
    if (!enabled || !locationId) return;
    let cancelled = false;
    api.list(locationId).then(
      (members) => {
        lastMembers.set(locationId, members);
        if (!cancelled) setResult({ key, members });
      },
      (e: unknown) => {
        if (!cancelled) setResult({ key, error: e instanceof Error ? e.message : 'Couldn’t load the members.' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, locationId, enabled, key]);

  const fresh = result?.key === key ? result : null;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    members: fresh?.members ?? (locationId ? (lastMembers.get(locationId) ?? null) : null),
    loading: enabled && !!locationId && !fresh,
    error: fresh?.error ?? null,
    retry,
  };
}
