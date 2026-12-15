import type { SQLiteDatabase } from 'expo-sqlite';

import { applyPage, deleteOlderGenerations, readSharedContacts, replaceSharedContacts } from '@/contacts/db';
import type { RemoteContact, RemoteSharedContact } from '@/contacts/types';
import type { SharedContact } from '@/sharedcontacts/types';

import type { SyncMember } from './types';

// One contact per person, from their record in each of the user's units: linked to every
// unit, with their role in each. `unit` is the first by name, as no unit is their main one.
export function contactsFromMembers(members: SyncMember[], unitNames: Map<string, string>): RemoteContact[] {
  const people = new Map<string, SyncMember[]>();
  for (const m of members) people.set(m.personId, [...(people.get(m.personId) ?? []), m]);
  return [...people].map(([id, records]) => {
    const units = records
      .map((m) => ({
        entityId: m.locationId,
        locationId: m.locationId,
        name: unitNames.get(m.locationId),
        membershipType: m.role === 'ADMIN' ? 'Admin' : 'Member',
        isPrimary: false,
      }))
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '') || a.entityId.localeCompare(b.entityId));
    const { firstName, lastName, mobile } = records[0];
    return { id, firstName, lastName, mobile, locationId: units[0].locationId, unit: units[0].name, units };
  });
}

export function toRemoteSharedContact(c: SharedContact): RemoteSharedContact {
  return {
    id: c.id,
    locationId: c.locationId ?? undefined,
    name: c.name,
    description: c.description || undefined,
    phone: c.phone ?? undefined,
    phoneCanSms: c.phoneCanSms,
    email: c.email ?? undefined,
    updatedAt: c.updatedAt,
  };
}

// Refills the tables Contacts reads (contacts with their search index and units, and shared
// contacts) from the offline copy's MEMBER and SHARED_CONTACT records. Units are small, so
// it's done whole. Must run inside the transaction that changed the records, so the two
// can't disagree.
//
// Until every scope has synced once, what's missing may only be not here yet, such as
// contacts saved by a version that synced them another way, so nothing is deleted.
export async function rebuildContacts(txn: SQLiteDatabase) {
  const read = async <T>(type: string) =>
    (await txn.getAllAsync<{ data: string }>('SELECT data FROM offline_records WHERE type = ?', [type])).map(
      (r) => JSON.parse(r.data) as T,
    );
  const scopes = await txn.getAllAsync<{ scope: string; name: string; last_synced_at: number | null }>(
    'SELECT scope, name, last_synced_at FROM offline_scopes',
  );
  const complete = scopes.every((s) => s.last_synced_at != null);

  const names = new Map(scopes.map((s) => [s.scope, s.name]));
  const last = await txn.getFirstAsync<{ n: number | null }>('SELECT MAX(generation) AS n FROM contacts');
  const generation = (last?.n ?? 0) + 1;
  await applyPage(txn, contactsFromMembers(await read<SyncMember>('MEMBER'), names), generation);
  if (complete) await deleteOlderGenerations(txn, generation);

  const shared = new Map<string, RemoteSharedContact>();
  if (!complete) for (const c of await readSharedContacts(txn)) shared.set(c.id, c);
  for (const c of await read<SharedContact>('SHARED_CONTACT')) shared.set(c.id, toRemoteSharedContact(c));
  await replaceSharedContacts(
    txn,
    [...shared.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  );
}
