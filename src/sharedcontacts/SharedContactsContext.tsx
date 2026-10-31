import { useSQLiteContext } from 'expo-sqlite';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { useContactsSync } from '@/contacts/ContactsContext';
import { readSharedContacts } from '@/contacts/db';
import type { RemoteSharedContact } from '@/contacts/types';
import { mockSharedContactsApi } from '@/mocks/sharedcontacts';
import { useOnCall } from '@/oncall/OnCallContext';

import { createSharedContactsApi } from './api';
import { fromSynced, type SharedContactSummary, type SharedContactsApi } from './types';

type SharedContactsContextValue = {
  api: SharedContactsApi;
  // The selected unit's contacts by name, or null until the local copy has been read.
  // The unit is On Call's, so Contacts shows one unit throughout.
  unitContacts: SharedContactSummary[] | null;
  // The statewide contacts by name, or null until the local copy has been read.
  stateContacts: SharedContactSummary[] | null;
  // Whether this member may add statewide contacts (a super user). False offline.
  canAddState: boolean;
  // Sync now, and re-check whether this member may change statewide contacts.
  refresh: () => Promise<void>;
  // Call after any change, so the change syncs down straight away.
  changed: () => void;
};

const SharedContactsContext = createContext<SharedContactsContextValue | null>(null);

// The contacts added by hand to the selected unit and statewide, shown on the Contacts tab.
// They come from the offline sync (the same one as members), so they show without a
// connection; adding and editing go through SESLogin's GraphQL API and then sync again.
export function SharedContactsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { getAccessToken } = useAuth();
  const { version, syncNow } = useContactsSync();
  const api = useMemo(
    () => (mockAuth ? mockSharedContactsApi : createSharedContactsApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
  const { location } = useOnCall();
  const [synced, setSynced] = useState<RemoteSharedContact[] | null>(null);
  const [canAddState, setCanAddState] = useState(false);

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

  const checkCanEdit = useCallback(
    // Offline it stays as it was: nothing can be saved then anyway.
    () => api.canEditState().then(setCanAddState, () => {}),
    [api],
  );

  useEffect(() => {
    checkCanEdit();
  }, [checkCanEdit]);

  const refresh = useCallback(async () => {
    await Promise.all([syncNow(), checkCanEdit()]);
  }, [syncNow, checkCanEdit]);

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
