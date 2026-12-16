import { createContext } from 'react';

export type SyncProgress = { received: number; total?: number };

export type ContactsSyncStatus = {
  syncing: boolean;
  progress: SyncProgress | null;
  lastSyncedAt: number | null;
  error: string | null;
  count: number;
  unitCount: number;
};

export type ContactsContextValue = {
  status: ContactsSyncStatus;
  // Bumped whenever the stored contacts may have changed, so queries know to re-run.
  version: number;
  // Starts a sync now, or joins the one already running.
  syncNow: () => Promise<void>;
  // Whether the user's instance has the member and unit directories (CONTACT_SYNC).
  // Without them, Contacts holds only the members of the user's units, and shared contacts.
  enabled: boolean;
};

// Apart from ContactsProvider, which imports the mock provider that also fills this.
export const ContactsContext = createContext<ContactsContextValue | null>(null);
