import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { useContactsSync } from '@/contacts/ContactsContext';
import { readSharedContacts } from '@/contacts/db';
import type { RemoteSharedContact } from '@/contacts/types';
import { mockSharedContactsApi } from '@/mocks/sharedcontacts';
import { useOffline } from '@/offline/OfflineContext';
import { useOnCallLocation } from '@/oncall/OnCallContext';
import { useUnits } from '@/units/UnitsContext';

import { createSharedContactsApi } from './api';
import { offlineSharedContacts } from './offline';
import { fromSynced, type SharedContactSummary, type SharedContactsApi } from './types';

type SharedContactsContextValue = {
  api: SharedContactsApi;
  // The selected unit's contacts by name, or null until the local copy has been read.
  // The unit is On Call's, so Contacts shows one unit throughout.
  unitContacts: SharedContactSummary[] | null;
  // The statewide contacts by name, or null until the local copy has been read.
  stateContacts: SharedContactSummary[] | null;
  // Whether this member may add statewide contacts (a super user). False until the units have loaded.
  canAddState: boolean;
  // Sync now, and re-read the units, which say whether this member may change statewide contacts.
  refresh: () => Promise<void>;
  // Call after any change, to pick up anything else that changed.
  changed: () => void;
};

const SharedContactsContext = createContext<SharedContactsContextValue | null>(null);

// The contacts added by hand to the selected unit and statewide, shown on the Contacts tab.
// They come from the offline copy (the same as members), so they show without a
// connection; adding and editing go through the GraphQL API, then update the copy.
export function SharedContactsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { getAccessToken } = useAuth();
  const { version, syncNow } = useContactsSync();
  const { reads } = useOffline();
  const api = useMemo(
    () =>
      mockAuth
        ? mockSharedContactsApi
        : offlineSharedContacts(createSharedContactsApi(createGraphQLRequest(getAccessToken)), reads),
    [getAccessToken, reads],
  );
  const location = useOnCallLocation();
  // A super user may change statewide contacts.
  const { isSuper: canAddState, reload: reloadUnits } = useUnits();
  const [synced, setSynced] = useState<RemoteSharedContact[] | null>(null);

  // Re-read the local copy whenever a sync commits.
  useEffect(() => {
    let cancelled = false;
    readSharedContacts(db)
      .then((rows) => !cancelled && setSynced(rows))
      .catch(() => !cancelled && setSynced([]));
    return () => {
      cancelled = true;
    };
  }, [db, version]);

  const refresh = useCallback(async () => {
    await Promise.all([syncNow(), reloadUnits()]);
  }, [syncNow, reloadUnits]);

  const changed = useCallback(() => {
    void syncNow();
  }, [syncNow]);

  const all = useMemo(() => synced?.map((c) => fromSynced(c, canAddState)) ?? null, [synced, canAddState]);
  const unitContacts = useMemo(
    () => (all && location ? all.filter((c) => c.locationId === location.id) : null),
    [all, location],
  );
  const stateContacts = useMemo(() => all?.filter((c) => c.statewide) ?? null, [all]);

  const value = useMemo(
    () => ({ api, unitContacts, stateContacts, canAddState, refresh, changed }),
    [api, unitContacts, stateContacts, canAddState, refresh, changed],
  );
  return <SharedContactsContext value={value}>{children}</SharedContactsContext>;
}

export function useSharedContacts() {
  const ctx = use(SharedContactsContext);
  if (!ctx) throw new Error('useSharedContacts must be used inside SharedContactsProvider');
  return ctx;
}
