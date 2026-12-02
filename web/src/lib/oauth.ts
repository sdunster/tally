import { CLIENT_ID, requestTokens } from "./session";

/**
 * Starting and finishing a sign-in to the member area: the authorization code flow
 * with PKCE, through Tally's own sign-in page (`/tally/sign-in`, the same one the app
 * opens), back to `/app/callback`.
 */

/** Must match `WEB_CALLBACK_PATH` in `api/src/oauth_clients.rs`. */
export const CALLBACK_PATH = "/app/callback";
const SIGN_IN_PATH = "/tally/sign-in";
/** The sign-in in progress in this tab. Per tab, as the redirects stay in it. */
const PENDING_KEY = "tally_web_sign_in";

interface PendingSignIn {
  state: string;
  verifier: string;
  /** Where in `/app` to go once signed in. */
  returnTo: string;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomString(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function s256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return base64url(new Uint8Array(digest));
}

function redirectUri(): string {
  return `${window.location.origin}${CALLBACK_PATH}`;
}

/** Only a path inside the member area, so a crafted link can't send anyone off-site. */
function safeReturnTo(path: string): string {
  return path.startsWith("/app") && !path.startsWith(CALLBACK_PATH)
    ? path
    : "/app";
}

/** Leave for Tally's sign-in page, to come back to `returnTo` signed in. */
export async function startSignIn(returnTo: string): Promise<void> {
  const pending: PendingSignIn = {
    state: randomString(),
    verifier: randomString(),
    returnTo: safeReturnTo(returnTo),
  };
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    code_challenge: await s256(pending.verifier),
    code_challenge_method: "S256",
    state: pending.state,
  });
  window.location.assign(`${SIGN_IN_PATH}?${params}`);
}

function takePending(): PendingSignIn | null {
  const raw = sessionStorage.getItem(PENDING_KEY);
  sessionStorage.removeItem(PENDING_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingSignIn;
  } catch {
    return null;
  }
}

/** The callback can't complete: it wasn't this tab's sign-in, or it was refused. */
export class SignInCallbackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SignInCallbackError";
  }
}

// An authorization code works once, and StrictMode runs effects twice in
// development: both runs share the one exchange.
let inFlight: { search: string; promise: Promise<string> } | null = null;

/**
 * Exchange the callback's code for a session. Resolves to where to go next.
 */
export function finishSignIn(search: string): Promise<string> {
  if (inFlight?.search !== search) {
    inFlight = { search, promise: exchange(search) };
  }
  return inFlight.promise;
}

async function exchange(search: string): Promise<string> {
  const params = new URLSearchParams(search);
  const pending = takePending();
  const code = params.get("code");
  if (!pending || !code || params.get("state") !== pending.state) {
    throw new SignInCallbackError(
      "This sign-in link has already been used, or was started in another tab.",
    );
  }
  await requestTokens({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
    code_verifier: pending.verifier,
  });
  return pending.returnTo;
}
