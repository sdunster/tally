import type { RequestParameters, Variables } from "relay-runtime";

import { getGraphQLEndpoint } from "./api";
import { clientHeaders } from "./clientInfo";
import { MutationFieldError } from "./relayErrors";
import { SignedOutError, clearSession, getAccessToken } from "./session";

async function post(
  token: string,
  request: RequestParameters,
  variables: Variables,
): Promise<Response> {
  const endpoint = getGraphQLEndpoint();
  try {
    return await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...clientHeaders(),
      },
      body: JSON.stringify({ query: request.text, variables }),
      cache: "no-store",
    });
  } catch (error) {
    throw new Error(
      `Failed to fetch GraphQL endpoint ${endpoint}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

/**
 * The one seam the member area's Relay `Network` goes through, as in toolbox and
 * SESLogin. On top of theirs it owns the access token: one is fetched (refreshed
 * if due) per request, and a 401 gets one more try with a refreshed token, since
 * an access token can stop working before the expiry this tab has for it.
 *
 * `onSignedOut` is called, and the request rejected with {@link SignedOutError},
 * only when the sign-in itself is gone: no tokens, or the API refused the refresh
 * token. Network failures and 5xx just reject, leaving the sign-in alone.
 *
 * A **query** with `errors` returns its partial `data` to Relay; a **mutation**
 * with `errors` throws {@link MutationFieldError}, since its write happened but
 * reading the result back failed.
 */
export async function fetchGraphQL(
  request: RequestParameters,
  variables: Variables,
  onSignedOut: () => void,
) {
  let resp: Response;
  try {
    const token = await getAccessToken();
    resp = await post(token, request, variables);
    if (resp.status === 401) {
      resp = await post(await getAccessToken(token), request, variables);
    }
    if (resp.status === 401) {
      // A fresh token refused too: the sign-in is no good.
      clearSession();
      throw new SignedOutError("The API refused a freshly refreshed token");
    }
  } catch (error) {
    if (error instanceof SignedOutError) onSignedOut();
    throw error;
  }
  if (!resp.ok) {
    throw new Error(`GraphQL request failed with HTTP ${resp.status}`);
  }

  const responseBody = await resp.json();
  const errors:
    ReadonlyArray<{ message?: string; path?: unknown }> | undefined =
    Array.isArray(responseBody?.errors) ? responseBody.errors : undefined;
  if (errors && errors.length > 0) {
    if (request.operationKind === "mutation") {
      throw new MutationFieldError(errors);
    }
    console.warn(
      `GraphQL query ${request.name ?? "unknown"} returned ${errors.length} field error(s):`,
      errors,
    );
  }
  return responseBody;
}
