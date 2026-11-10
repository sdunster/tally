import { AppState } from 'react-native';

// Dev-only request telemetry: with EXPO_PUBLIC_NET_TELEMETRY_URL set (say,
// http://localhost:8099 for the iOS simulator), every fetch is timed and reported to
// scripts/net-telemetry.mjs, which writes them to a JSONL file. Only what's needed to see
// the shape of the traffic is sent: method, URL without its query, GraphQL operation name,
// status, size and timings. Never headers or bodies. Off in release builds.
const collectorUrl = __DEV__ ? process.env.EXPO_PUBLIC_NET_TELEMETRY_URL : undefined;

type Event =
  | {
      type: 'request';
      seq: number;
      op: string | null;
      method: string;
      url: string;
      start: number;
      duration: number;
      status: number | null;
      bytes: number | null;
      error: string | null;
      appState: string | null;
    }
  | { type: 'mark'; name: string; at: number };

if (collectorUrl) {
  const originalFetch = globalThis.fetch;
  const session = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  // Times are ms since this module loaded, which is about when the JS bundle started.
  const t0 = performance.now();
  const now = () => Math.round(performance.now() - t0);
  let seq = 0;
  let queue: Event[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    timer = null;
    const events = queue;
    queue = [];
    originalFetch(collectorUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, startedAt: Date.now() - now(), events }),
    }).catch(() => {});
  };
  const record = (event: Event) => {
    queue.push(event);
    timer ??= setTimeout(flush, 250);
  };

  const describe = (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (
      init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')
    ).toUpperCase();
    const body = typeof init?.body === 'string' ? init.body : '';
    const op = /\b(?:query|mutation)\s+(\w+)/.exec(body)?.[1] ?? null;
    return { url: raw.split('?')[0], method, op };
  };

  record({ type: 'mark', name: 'bundle-start', at: 0 });
  AppState.addEventListener('change', (state) => record({ type: 'mark', name: `appstate:${state}`, at: now() }));

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const { url, method, op } = describe(input, init);
    const start = now();
    const base = {
      type: 'request' as const,
      seq: ++seq,
      op,
      method,
      url,
      start,
      appState: AppState.currentState ?? null,
    };
    try {
      const res = await originalFetch(input, init);
      const length = res.headers.get('content-length');
      record({
        ...base,
        duration: now() - start,
        status: res.status,
        bytes: length ? Number(length) : null,
        error: null,
      });
      return res;
    } catch (e) {
      record({
        ...base,
        duration: now() - start,
        status: null,
        bytes: null,
        error: e instanceof Error ? e.message : String(e),
      });
      throw e;
    }
  };
}
