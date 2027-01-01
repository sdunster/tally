import {
  Environment,
  Network,
  RecordSource,
  Store,
  type FetchFunction,
} from "relay-runtime";

import { fetchGraphQL } from "./graphql";

/**
 * Not records of their own: their `id` is that of the person or record they are about,
 * whose record they would otherwise be mixed up with, or is only unique within it.
 */
const BORROWED_IDS = new Set([
  "Party",
  "ChangePerson",
  "ChangeReference",
  "LocationShare",
  // Unique only within its check, and the same in every version of it.
  "ReadinessStep",
  // Has its asset's ID.
  "ReadinessMedia",
]);

/** What the store files a record under. One with no ID goes under what it is on. */
const getDataID = (value: { [key: string]: unknown }, type: string) =>
  BORROWED_IDS.has(type) ? undefined : value.id;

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
    getDataID,
  });
}
