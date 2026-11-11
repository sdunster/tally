import type { GraphQLRequest } from '@/api/graphql';
import type { SesLoginTarget } from '@/auth/seslogintarget';

// Refresh this long before the token expires, so a request never goes out with one about to lapse.
const EXPIRY_MARGIN = 60;

type Assertion = { assertion: string; tokenUrl: string; graphqlUrl: string; expiresAt: number };
type Token = { accessToken: string; expiresAt: number; graphqlUrl: string };

export type SesLoginToken = {
  getAccessToken: (forceRefresh?: boolean) => Promise<string>;
  // SESLogin's GraphQL URL, learned from the assertion response; only valid once a token has been fetched.
  graphqlUrl: () => string;
};

const nowSeconds = () => Date.now() / 1000;

// A token source for SESLogin's self sign-in API on Tally's own backend. Tally's API signs a short-lived assertion for
// the signed-in person; SESLogin's token endpoint trades it for an access token that can only sign in and out. The token
// is kept in memory (there is no refresh token: a new one is simply exchanged for) and must be dropped with the session.
// `target` picks the SESLogin site (a developer option). Prod's query doesn't mention it at all, so an API without the
// argument still works: naming the `SesLoginTarget` type fails validation there even with no variables.
const ASSERTION = 'assertion tokenUrl graphqlUrl expiresAt';
const PROD_QUERY = `mutation TallySesLoginAssertion { sesLoginAssertion { ${ASSERTION} } }`;
const TARGET_QUERY = `mutation TallySesLoginAssertionFor($target: SesLoginTarget!) { sesLoginAssertion(target: $target) { ${ASSERTION} } }`;

export function createSesLoginToken(request: GraphQLRequest, target: SesLoginTarget = 'PROD'): SesLoginToken {
  let token: Token | null = null;
  let exchanging: Promise<Token> | null = null;

  async function exchange(): Promise<Token> {
    const { sesLoginAssertion: a } =
      target === 'PROD'
        ? await request<{ sesLoginAssertion: Assertion }>(PROD_QUERY)
        : await request<{ sesLoginAssertion: Assertion }>(TARGET_QUERY, { target });
    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: a.assertion,
      client_id: 'tally',
      scope: 'tally_sign_in',
      resource: a.graphqlUrl,
    });
    let res: Response;
    try {
      res = await fetch(a.tokenUrl, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
    } catch {
      throw new Error('Couldn’t reach SESLogin');
    }
    const json = (await res.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    } | null;
    if (!res.ok || !json?.access_token) {
      if (json?.error === 'invalid_grant') {
        throw new Error(json.error_description || 'Your Tally email isn’t on an SES member record');
      }
      throw new Error(json?.error_description || `SESLogin sign-in failed (HTTP ${res.status})`);
    }
    return {
      accessToken: json.access_token,
      expiresAt: nowSeconds() + (json.expires_in ?? 0),
      graphqlUrl: a.graphqlUrl,
    };
  }

  return {
    async getAccessToken(forceRefresh = false) {
      if (token && !forceRefresh && token.expiresAt - EXPIRY_MARGIN > nowSeconds()) return token.accessToken;
      // Share one exchange between concurrent callers, as AuthContext does for refreshing.
      exchanging ??= exchange()
        .then((t) => (token = t))
        .finally(() => {
          exchanging = null;
        });
      return (await exchanging).accessToken;
    },
    graphqlUrl() {
      if (!token) throw new Error('Not signed in to SESLogin');
      return token.graphqlUrl;
    },
  };
}
