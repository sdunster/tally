/**
 * Thrown by `fetchGraphQL` when a **mutation** response comes back with a
 * populated `errors` array. Unlike a query (which returns its partial `data`
 * straight to Relay, since a nested field failure there just means one field
 * is missing), a mutation that reports a field error already performed its
 * write — but something in the response couldn't be read back, so treating it
 * as a normal thrown network/GraphQL error is the safer default: it reaches
 * `onError`, not `onCompleted`.
 */
export class MutationFieldError extends Error {
  readonly errors: ReadonlyArray<{ message?: string; path?: unknown }>;

  constructor(errors: ReadonlyArray<{ message?: string; path?: unknown }>) {
    const first = errors[0];
    super(first?.message ?? "GraphQL mutation returned errors");
    this.name = "MutationFieldError";
    this.errors = errors;
  }
}

/** The API's code for what went wrong (`FORBIDDEN`, `RATE_LIMITED`…), if it gave one. */
export function errorCode(error: unknown): string | undefined {
  if (!(error instanceof MutationFieldError)) return undefined;
  const [first] = error.errors as readonly { extensions?: { code?: string } }[];
  return first?.extensions?.code;
}

/** Whether the API refused a change because the record had changed. */
export function isConflict(error: unknown): boolean {
  return (
    error instanceof MutationFieldError &&
    error.errors.some(
      (e) =>
        (e as { extensions?: { code?: string } }).extensions?.code ===
        "CONFLICT",
    )
  );
}

/**
 * Whether trying the same thing again may work: the request never got through, the
 * server failed, or the record kept changing. Any other refusal would be repeated.
 */
export function isRetryable(error: unknown): boolean {
  if (error instanceof MutationFieldError)
    return ["INTERNAL", "INTERNAL_SERVER_ERROR", "CONFLICT"].includes(
      errorCode(error) ?? "",
    );
  // `fetch` failing, or `fetchGraphQL` saying that it did.
  return (
    error instanceof TypeError ||
    (error instanceof Error &&
      (error.cause instanceof TypeError || /HTTP 5\d\d/.test(error.message)))
  );
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
