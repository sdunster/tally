import { contactsConfig } from './config';
import type { SyncPage } from './types';

export type FetchPage = (args: { cursor: string | null; limit: number; signal?: AbortSignal }) => Promise<SyncPage>;

// The server no longer has the history this cursor points into; start a full sync again.
export class CursorExpiredError extends Error {}

export class SyncHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createFetchPage(getAccessToken: (forceRefresh?: boolean) => Promise<string | null>): FetchPage {
  return async ({ cursor, limit, signal }) => {
    const url = new URL(contactsConfig.syncUrl);
    url.searchParams.set('limit', String(limit));
    if (cursor) url.searchParams.set('cursor', cursor);

    const request = async (forceRefresh: boolean) => {
      const token = await getAccessToken(forceRefresh);
      if (!token) throw new SyncHttpError(401, 'Not signed in');
      // A full sync is several MB of JSON, so it must come gzipped. Don't set
      // Accept-Encoding here: iOS, Android and browsers already send it, and on Android
      // setting it by hand turns off OkHttp's transparent decompression.
      return fetch(url.toString(), {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        signal,
      });
    };

    let res = await request(false);
    // The access token may have been revoked or expired early; refresh once and retry.
    if (res.status === 401) res = await request(true);

    if (res.status === 410) throw new CursorExpiredError('Sync cursor expired');
    if (res.status === 503) throw new SyncHttpError(503, 'The server is busy. Try again later.');
    if (!res.ok) throw new SyncHttpError(res.status, `Sync failed (HTTP ${res.status})`);

    const body = (await res.json()) as Partial<SyncPage>;
    if (
      !Array.isArray(body.contacts) ||
      (body.units !== undefined && !Array.isArray(body.units)) ||
      (body.sharedContacts !== undefined && !Array.isArray(body.sharedContacts)) ||
      typeof body.nextCursor !== 'string' ||
      typeof body.hasMore !== 'boolean'
    ) {
      throw new Error('Unexpected response from the sync endpoint');
    }
    return body as SyncPage;
  };
}
