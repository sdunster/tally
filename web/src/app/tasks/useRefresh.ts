import { useEffect, useRef } from "react";
import { fetchQuery, useRelayEnvironment } from "react-relay";
import type {
  GraphQLTaggedNode,
  OperationType,
  Subscription,
  VariablesOf,
} from "relay-runtime";

const POLL_MS = 60_000;

// Lists are read from an index that can lag a write by a moment.
const SETTLE_MS = 2_500;

/**
 * Reads `query` again now and then, and on coming back to the tab, since the whole unit
 * changes what is on it. Returns what to call after a change made here, which is shown from
 * the store until it is safe to read again. `justChanged` says whether a change was made
 * just before coming to this page, which is then read again soon too.
 */
export function useRefresh<T extends OperationType>(
  query: GraphQLTaggedNode,
  variables: VariablesOf<T>,
  justChanged?: () => boolean,
): () => void {
  const environment = useRelayEnvironment();
  const key = JSON.stringify(variables);
  const changedAt = useRef(0);
  const reading = useRef<Subscription | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refresh = useRef(() => {});

  useEffect(() => {
    const read = () => {
      if (document.visibilityState !== "visible" || reading.current) return;
      if (Date.now() - changedAt.current < SETTLE_MS) return;
      reading.current = fetchQuery<T>(
        environment,
        query,
        JSON.parse(key) as VariablesOf<T>,
        { fetchPolicy: "network-only" },
      ).subscribe({
        complete: () => (reading.current = null),
        // Offline for a moment: the next one will do.
        error: () => (reading.current = null),
      });
    };
    refresh.current = read;
    const soon = justChanged?.() ? setTimeout(read, SETTLE_MS) : undefined;
    const timer = setInterval(read, POLL_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      clearTimeout(soon);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
      reading.current?.unsubscribe();
      reading.current = null;
    };
  }, [environment, query, key, justChanged]);

  useEffect(() => () => clearTimeout(settle.current), []);

  return () => {
    changedAt.current = Date.now();
    // Asked for before the change, so it may not have it.
    reading.current?.unsubscribe();
    reading.current = null;
    clearTimeout(settle.current);
    settle.current = setTimeout(() => refresh.current(), SETTLE_MS);
  };
}
