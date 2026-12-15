import type { OfflineReads } from '@/offline/reads';

import type { SharedContactsApi } from './types';

// The shared contacts API, storing each change so Contacts shows it straight away. (The
// lists come from the offline copy already.) A statewide contact has no unit to store it
// under, so it shows once the sync that follows every change is done.
export function offlineSharedContacts(api: SharedContactsApi, reads: OfflineReads): SharedContactsApi {
  return {
    contact: (id) => reads.needsServer(() => api.contact(id)),
    createContact: (...args) => reads.save('SHARED_CONTACT', () => api.createContact(...args)),
    updateContact: (...args) => reads.save('SHARED_CONTACT', () => api.updateContact(...args)),
    deleteContact: (id) => reads.remove('SHARED_CONTACT', id, () => api.deleteContact(id)),
  };
}
