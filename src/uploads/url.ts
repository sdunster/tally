import { apiConfig } from '@/api/config';

// The API's origin (scheme, host and port), taken from the GraphQL URL.
function apiOrigin(): string {
  return /^(https?:\/\/[^/?#]+)/i.exec(apiConfig.graphqlUrl)?.[1] ?? '';
}

// Upload and media URLs from SESLogin may be relative (`/media/...`); this makes them
// absolute against the API's origin. Absolute URLs are returned as they are.
export function resolveApiUrl(relativeOrAbsolute: string): string;
export function resolveApiUrl(relativeOrAbsolute: string | null | undefined): string | null;
export function resolveApiUrl(relativeOrAbsolute: string | null | undefined): string | null {
  if (!relativeOrAbsolute) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(relativeOrAbsolute)) return relativeOrAbsolute;
  return `${apiOrigin()}${relativeOrAbsolute.startsWith('/') ? '' : '/'}${relativeOrAbsolute}`;
}
