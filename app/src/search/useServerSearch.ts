import { useEffect, useMemo, useRef, useState } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { useDebounced } from '@/contacts/useContactSearch';
import { mockSearchApi } from '@/mocks/search';
import { useOffline } from '@/offline/OfflineContext';
import { useFilteredUnits, useUnits } from '@/units/UnitsContext';

import { createSearchApi, SERVER_TYPES, searchable, type ServerGroup, type ServerType } from './server';

// Longer than the phone's own search waits: each search reads the server's tables.
export const SERVER_DEBOUNCE_MS = 400;
// How many of each type at first, and with "Show all": as many as the server gives.
export const SERVER_FIRST = 5;
export const SERVER_MOST = 50;

// Nothing to ask; asking; answered; can't ask without a connection; asking failed.
export type ServerState = 'idle' | 'waiting' | 'done' | 'offline' | 'failed';

type Answer = { key: string; groups: ServerGroup[]; failed: boolean };

// What the server finds for `input`, in the units chosen in Profile: tasks, events,
// reservations, meetings and topics. `expanded` are the types to show all of.
export function useServerSearch(
  input: string,
  expanded: ReadonlySet<string>,
): { groups: ServerGroup[]; state: ServerState; retry: () => void } {
  const { getAccessToken } = useAuth();
  const api = useMemo(
    () => (mockAuth ? mockSearchApi : createSearchApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const { online } = useOffline();
  const { units } = useUnits();
  const shown = useFilteredUnits(units);
  const locationIds = useMemo(() => (shown ?? []).map((u) => u.id), [shown]);

  const debounced = useDebounced(input, SERVER_DEBOUNCE_MS);
  const text = input.trim() && searchable(input) ? debounced.trim() : '';
  const wide = useMemo(() => SERVER_TYPES.filter((t) => expanded.has(t)), [expanded]);
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([text, locationIds, wide, attempt]);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const request = useRef(0);

  useEffect(() => {
    const id = ++request.current;
    // From `key`, so a new but equal list of units doesn't ask again.
    const [text, locationIds, wide] = JSON.parse(key) as [string, string[], ServerType[]];
    if (!text || !online || !locationIds.length) return;
    const narrow = SERVER_TYPES.filter((t) => !wide.includes(t));
    const ask = (types: ServerType[], limit: number) =>
      types.length ? api.search(locationIds, text, types, limit) : Promise.resolve([]);
    Promise.all([ask(narrow, SERVER_FIRST), ask(wide, SERVER_MOST)])
      .then(
        ([a, b]): Answer => {
          const all = [...a, ...b];
          // In the usual order, whichever request each came from.
          const groups = SERVER_TYPES.flatMap((t) => all.filter((g) => g.type === t));
          return { key, groups, failed: false };
        },
        (): Answer => ({ key, groups: [], failed: true }),
      )
      .then((a) => {
        if (id === request.current) setAnswer(a);
      });
  }, [api, key, online]);

  const retry = () => setAttempt((n) => n + 1);

  if (!input.trim() || !searchable(input) || !locationIds.length) return { groups: [], state: 'idle', retry };
  if (!online) return { groups: [], state: 'offline', retry };
  if (answer?.key !== key) return { groups: answer?.failed ? [] : (answer?.groups ?? []), state: 'waiting', retry };
  return { groups: answer.groups, state: answer.failed ? 'failed' : 'done', retry };
}
