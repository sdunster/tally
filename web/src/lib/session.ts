import { getGraphQLEndpoint } from "./api";
import { clientHeaders } from "./clientInfo";

/**
 * The member area's sign-in (`/app/*`): Tally's own OAuth flow, as the `tally-web`
 * client (`api/src/oauth_clients.rs`). The tokens live in `localStorage`, so every
 * tab shares one sign-in.
 *
 * The API rotates refresh tokens and treats a reused one as stolen, revoking the
 * whole sign-in (`token_refresh` in `api/src/oauth_http.rs`). So two tabs must
 * never refresh with the same token: a refresh holds a Web Lock shared by every
 * tab, and once it has the lock, uses whatever another tab already refreshed to.
 */

export const CLIENT_ID = "tally-web";

const SESSION_KEY = "tally_web_session";
/**
 * Set once the member asks not to be warned before downloading photos. Forgotten with
 * the session, so that the next person to sign in here is warned.
 */
export const SKIP_DOWNLOAD_WARNING_KEY = "tally_web_skip_download_warning";
const REFRESH_LOCK = "tally_web_session_refresh";
/** Refresh this long before the access token expires, to allow for clock skew. */
const EXPIRY_MARGIN_MS = 60_000;

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** When the access token expires, in epoch milliseconds. */
  expiresAt: number;
}

/** There is no sign-in, or the API refused it: sign in again. */
export class SignedOutError extends Error {
  constructor(message = "Signed out") {
    super(message);
    this.name = "SignedOutError";
  }
}

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Session>;
    if (
      typeof s.accessToken !== "string" ||
      typeof s.refreshToken !== "string" ||
      typeof s.expiresAt !== "number"
    ) {
      return null;
    }
    return s as Session;
  } catch {
    return null;
  }
}

function saveSession(session: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SKIP_DOWNLOAD_WARNING_KEY);
}

/**
 * Calls `handler` when another tab signs out (or its sign-in is refused). Returns
 * an unsubscribe function. Not called for this tab's own changes.
 */
export function onSignedOutElsewhere(handler: () => void): () => void {
  const listener = (e: StorageEvent) => {
    if ((e.key === SESSION_KEY || e.key === null) && !getSession()) handler();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

/** The API's OAuth token endpoint, beside its GraphQL endpoint. */
export function tokenEndpoint(): string {
  const api = new URL(getGraphQLEndpoint(), window.location.href);
  return new URL("/oauth/token", api.origin).toString();
}

interface TokenReply {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

/**
 * POST to the token endpoint and store the session it returns. A refused grant
 * (`invalid_grant`) clears any stored session and throws {@link SignedOutError};
 * anything else (network, 5xx) throws a plain error and leaves it alone, so a blip
 * never signs anyone out.
 */
export async function requestTokens(
  params: Record<string, string>,
): Promise<Session> {
  const resp = await fetch(tokenEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      ...clientHeaders(),
    },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
    cache: "no-store",
  });
  const body = (await resp.json().catch(() => null)) as
    | (Partial<TokenReply> & { error?: string; error_description?: string })
    | null;
  if (!resp.ok || !body?.access_token || !body.refresh_token) {
    if (body?.error === "invalid_grant") {
      clearSession();
      throw new SignedOutError(body.error_description ?? "invalid_grant");
    }
    throw new Error(
      `Token request failed (HTTP ${resp.status}${body?.error ? `, ${body.error}` : ""})`,
    );
  }
  const session = {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
  saveSession(session);
  return session;
}

let tabQueue: Promise<unknown> = Promise.resolve();

/**
 * Run `fn` holding the cross-tab refresh lock. Without Web Locks, only this tab's
 * refreshes are kept apart.
 */
function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(REFRESH_LOCK, fn);
  }
  const run = tabQueue.then(fn, fn);
  tabQueue = run.catch(() => {});
  return run;
}

/**
 * Refresh the session `stale` was read from, unless another tab (or another
 * request in this one) has already done so while this waited for the lock.
 */
function refresh(stale: Session): Promise<Session> {
  return withRefreshLock(async () => {
    const current = getSession();
    if (!current) throw new SignedOutError();
    if (current.refreshToken !== stale.refreshToken) return current;
    return requestTokens({
      grant_type: "refresh_token",
      refresh_token: current.refreshToken,
    });
  });
}

/**
 * A current access token, refreshed first if it has expired or is about to. With
 * `rejected`, the token the API just refused: it is refreshed even if it hasn't
 * expired, unless the session has already moved on from it. Throws
 * {@link SignedOutError} when there is no sign-in or the API refused it.
 */
export async function getAccessToken(rejected?: string): Promise<string> {
  const session = getSession();
  if (!session) throw new SignedOutError();
  if (rejected !== undefined && session.accessToken !== rejected) {
    return session.accessToken;
  }
  if (
    rejected === undefined &&
    session.expiresAt - EXPIRY_MARGIN_MS > Date.now()
  ) {
    return session.accessToken;
  }
  return (await refresh(session)).accessToken;
}
