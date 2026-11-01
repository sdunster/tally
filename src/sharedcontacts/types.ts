import type { RemoteSharedContact } from '@/contacts/types';

// A shared contact is one added by hand: a unit's own, such as its Duty Officer phone, or
// a statewide one, such as the SOC, the EAP or peer support. Timestamps are Unix seconds.

// What Contacts shows, from the offline sync (see docs/sync-api.md), so it works without
// a connection.
export type SharedContactSummary = {
  id: string;
  name: string;
  // Plain text; empty when there is none.
  description: string;
  phone: string | null;
  // Whether `phone` takes text messages. Always false without a phone.
  phoneCanSms: boolean;
  email: string | null;
  statewide: boolean;
  // Null for a statewide contact.
  locationId: string | null;
  // Anyone at the unit can change its contacts; only super users statewide ones.
  viewerCanEdit: boolean;
  updatedAt: number;
};

// Mirrors SESLogin's `SharedContact` GraphQL type, which the editor reads and writes.
export type SharedContact = SharedContactSummary & {
  version: number;
  updatedBy: string | null;
};

// A synced contact as Contacts shows it. `isSuper` decides whether a statewide one can
// be edited; a unit's always can.
export function fromSynced(c: RemoteSharedContact, isSuper: boolean): SharedContactSummary {
  return {
    id: c.id,
    name: c.name,
    description: c.description ?? '',
    phone: c.phone ?? null,
    phoneCanSms: c.phoneCanSms,
    email: c.email ?? null,
    statewide: !c.locationId,
    locationId: c.locationId ?? null,
    viewerCanEdit: !!c.locationId || isSuper,
    updatedAt: c.updatedAt,
  };
}

// The editable fields of a contact. Every field is sent on save, so null clears it.
export type SharedContactInput = {
  name: string;
  description: string;
  phone: string | null;
  phoneCanSms: boolean;
  email: string | null;
};

// Reading the lists goes through the offline sync; this is the rest of SESLogin's API.
export type SharedContactsApi = {
  // Whether this member may add and change statewide contacts (a super user).
  canEditState(): Promise<boolean>;
  contact(id: string): Promise<SharedContact | null>;
  // A unit's contact, or a statewide one when `locationId` is null.
  createContact(locationId: string | null, input: SharedContactInput): Promise<SharedContact>;
  updateContact(id: string, expectedVersion: number, input: SharedContactInput): Promise<SharedContact>;
  deleteContact(id: string): Promise<void>;
};

// Contacts whose name or description contains every word of the search, ignoring case.
export function contactsMatching<T extends SharedContactSummary>(contacts: T[] | null, query: string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return contacts ?? [];
  return (contacts ?? []).filter((contact) => {
    const text = `${contact.name} ${contact.description}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
