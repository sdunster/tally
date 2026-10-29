import Constants from 'expo-constants';

import { authConfig } from '@/auth/config';

export type ContactsConfig = {
  // SESLogin's offline sync feed: contacts and units. See docs/sync-api.md.
  syncUrl: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as { contacts?: Partial<ContactsConfig> };

export const contactsConfig: ContactsConfig = {
  syncUrl: extra.contacts?.syncUrl ?? `${authConfig.issuer}/api/v1/sync`,
};

// How stale the local copy may get before an automatic sync while the app is open.
export const SYNC_INTERVAL_MS = 15 * 60 * 1000;

// Contacts requested per page (the server allows 1–2000). It may return fewer.
export const SYNC_PAGE_SIZE = 1000;
