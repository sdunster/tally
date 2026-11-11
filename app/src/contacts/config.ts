import { authConfig } from '@/auth/config';

export type ContactsConfig = {
  // The offline sync feed: shared contacts, and on SESLogin the member and unit directories. See docs/sync-api.md.
  readonly syncUrl: string;
};

export const contactsConfig: ContactsConfig = {
  get syncUrl() {
    return `${authConfig.issuer}/api/v1/sync`;
  },
};

// How stale the local copy may get before an automatic sync while the app is open.
export const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

// Contacts requested per page (the server allows 1–2000). It may return fewer.
export const SYNC_PAGE_SIZE = 1000;
