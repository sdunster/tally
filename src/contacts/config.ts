import Constants from 'expo-constants';

import { authConfig } from '@/auth/config';

export type ContactsConfig = {
  // SESLogin's contacts change feed. See docs/contacts-sync-api.md.
  syncUrl: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as { contacts?: Partial<ContactsConfig> };

export const contactsConfig: ContactsConfig = {
  syncUrl: extra.contacts?.syncUrl ?? `${authConfig.issuer}/api/v1/contacts/sync`,
};

// How stale the local copy may get before an automatic sync while the app is open.
export const SYNC_INTERVAL_MS = 15 * 60 * 1000;

// Contacts requested per page. The server may return fewer.
export const SYNC_PAGE_SIZE = 1000;
