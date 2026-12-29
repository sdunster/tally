import type { Operations } from './__generated__/operations';
import { apiConfig } from './config';

// A GraphQL error from the API. `code` is its `extensions.code`, e.g. FORBIDDEN,
// NOT_FOUND, CONFLICT or BAD_REQUEST.
export class GraphQLRequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    // The HTTP status, when the request itself failed.
    readonly status?: number,
  ) {
    super(message);
  }
}

// The name in an operation’s text: the word after its type.
type OperationName<Query extends string> = Query extends `${'query' | 'mutation'} ${infer Rest}`
  ? Rest extends `${infer Word} ${string}`
    ? Word extends `${infer Name}(${string}`
      ? Name
      : Word
    : never
  : never;

type OperationArgs<Name> = [Name] extends [never]
  ? [error: { 'The operation’s name isn’t in the query’s type, which is only `string`': never }]
  : Name extends keyof Operations
    ? Record<never, never> extends Operations[Name]['variables']
      ? [variables?: Operations[Name]['variables']]
      : [variables: Operations[Name]['variables']]
    : [error: { 'This operation has no generated types: run `npm run graphql`': never }];

// What the API returns for one of the operations in src/, by its name.
export type OperationResult<Name extends keyof Operations> = Operations[Name]['result'];

// Sends one of the app's operations to Tally's API. The types of its variables and result come from the API's schema,
// by the operation's name (see scripts/graphql-types.mjs).
export type GraphQLRequest = <const Query extends string>(
  query: Query,
  ...args: OperationArgs<OperationName<Query>>
) => Promise<OperationName<Query> extends keyof Operations ? OperationResult<OperationName<Query>> : never>;

// The same for an operation the schema can't check: one sent to SESLogin, or only put together at runtime. The caller
// says what comes back.
export type UncheckedGraphQLRequest = <T>(query: string, variables?: Record<string, unknown>) => Promise<T>;

type GraphQLResponse<T> = {
  data?: T | null;
  errors?: { message: string; extensions?: { code?: string } }[];
};

// A minimal typed client for the API's GraphQL endpoint (Tally's own, or SESLogin's): one POST per operation, with the
// signed-in user's access token. Pass it on as a `GraphQLRequest`, to have the operations checked. It posts to the configured
// API unless given a `url`, which may be a function for one only known once the token has been fetched (SESLogin's).
export function createGraphQLRequest(
  getAccessToken: (forceRefresh?: boolean) => Promise<string | null>,
  // Read per request, not here: long-lived clients are made before the stored environment is loaded, and would
  // otherwise keep sending (say) a preprod token to prod.
  url: string | (() => string) = () => apiConfig.graphqlUrl,
): UncheckedGraphQLRequest {
  return async <T>(query: string, variables?: Record<string, unknown>) => {
    const send = async (forceRefresh: boolean) => {
      const token = await getAccessToken(forceRefresh);
      if (!token) throw new GraphQLRequestError('Not signed in', 'UNAUTHENTICATED');
      return fetch(typeof url === 'function' ? url() : url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query, variables }),
      });
    };

    let res = await send(false);
    // The access token may have been revoked or expired early; refresh once and retry.
    if (res.status === 401) res = await send(true);
    if (!res.ok) throw new GraphQLRequestError(`Request failed (HTTP ${res.status})`, undefined, res.status);

    const body = (await res.json()) as GraphQLResponse<T>;
    const error = body.errors?.[0];
    if (error) throw new GraphQLRequestError(error.message, error.extensions?.code);
    if (body.data == null) throw new GraphQLRequestError('Empty response from the server');
    return body.data;
  };
}
