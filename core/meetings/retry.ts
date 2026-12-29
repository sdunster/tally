// How often a change is tried against what the API has now, when someone else has changed the
// item or the agenda first, before giving up.
export const ATTEMPTS = 3;

// How long until something that couldn't be saved (no signal, say) is tried again.
export const RETRY_MS = 10_000;

// Whether the same request may work later though the API refused it with `code`: it failed, or
// the item kept changing. Any other refusal would only be repeated. Each client also tries
// again when the request never got through, which it has its own errors for.
export const isRetryableCode = (code: string | null | undefined): boolean =>
  code === 'INTERNAL' || code === 'INTERNAL_SERVER_ERROR' || code === 'CONFLICT';
