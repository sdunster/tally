import { byName, withLinkedDocuments, type OfflineReads } from '@/offline/reads';
import type { SyncMember } from '@/offline/types';
import type { SharedContact } from '@/sharedcontacts/types';

import type { OnCallApi, OnCallPerson, OnCallRole } from './types';

// Roles with the people's current names: a role is stored with the names as they were when
// it last changed. Anyone no longer stored keeps the name they had.
async function current(reads: OfflineReads, locationId: string, roles: OnCallRole[]): Promise<OnCallRole[]> {
  const members = await reads.list<SyncMember>('MEMBER', locationId);
  const contacts = await reads.list<SharedContact>('SHARED_CONTACT', locationId);
  const names = new Map([
    ...(members ?? []).map((m): [string, string] => [`MEMBER ${m.personId}`, m.name]),
    ...(contacts ?? []).map((c): [string, string] => [`CONTACT ${c.id}`, c.name]),
  ]);
  const named = (p: OnCallPerson): OnCallPerson => ({ ...p, name: names.get(`${p.kind} ${p.id}`) ?? p.name });
  return withLinkedDocuments(
    reads,
    roles.map((r) => ({ ...r, primary: r.primary && named(r.primary), secondaries: r.secondaries.map(named) })),
  );
}

// The On Call API, reading roles from the offline copy without a connection.
export function offlineOnCall(api: OnCallApi, reads: OfflineReads): OnCallApi {
  return {
    roles: (locationId) =>
      reads.read(
        () => api.roles(locationId),
        async () => {
          const roles = await reads.list<OnCallRole>('ON_CALL_ROLE', locationId);
          return roles && current(reads, locationId, roles.sort(byName((r) => r.name)));
        },
      ),
    role: (id) =>
      reads.read(
        () => api.role(id),
        async () => {
          const role = await reads.one<OnCallRole>('ON_CALL_ROLE', id);
          return role && (await current(reads, role.locationId, [role]))[0];
        },
      ),
    createRole: (...args) => reads.save('ON_CALL_ROLE', () => api.createRole(...args)),
    updateRole: (...args) => reads.save('ON_CALL_ROLE', () => api.updateRole(...args)),
    deleteRole: (id) => reads.remove('ON_CALL_ROLE', id, () => api.deleteRole(id)),
  };
}
