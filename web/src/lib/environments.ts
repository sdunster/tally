import {
  Environment,
  Network,
  RecordSource,
  Store,
  type FetchFunction,
} from "relay-runtime";

import { fetchGraphQL } from "./graphql";

/**
 * The Relay environment for the member area (`/app/*`). Tokens are read per
 * request (see `fetchGraphQL`), so the environment, and its store, last as long
 * as the session does.
 */
export function createMemberEnvironment(onSignedOut: () => void): Environment {
  const fetchFn: FetchFunction = (request, variables) =>
    fetchGraphQL(request, variables, onSignedOut);
  return new Environment({
    network: Network.create(fetchFn),
    store: new Store(new RecordSource()),
  });
}
