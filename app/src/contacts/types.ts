import type { DirectoryUnit } from '@/directory/types';

// A phone number as the SES directory stores it. Only `Contact.mobile` is guaranteed to be
// E.164; these come as written. `types` are the directory's contact types, such as
// "Primary Telephone", "Personal Mobile Phone" or "SMS".
export type ContactPhone = { number: string; types: string[] };

// An SES qualification. `id` is SES's own and the stable key; `name` is for display.
export type CapabilityTag = { id: number; name?: string; description?: string };

// One of a member's places in the SES directory. Besides SESLogin units these include
// clusters, Community Action Teams, zone capability units and staff sections, which have
// no `locationId`.
export type UnitAssignment = {
  entityId: string;
  name?: string;
  code?: string;
  // Set when the entity is a SESLogin unit; matches `DirectoryUnit.id`.
  locationId?: string;
  zone?: string;
  // Member, Probationary, Life, …
  membershipType?: string;
  ranks?: string[];
  roles?: string[];
  // Paid-staff positions.
  positions?: string[];
  // The home assignment.
  isPrimary: boolean;
};

// A contact as stored locally and shown in the UI.
export type Contact = {
  id: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  memberNumber: string | null;
  // The primary unit's id and name.
  locationId: string | null;
  unit: string | null;
  // The first Australian mobile, E.164.
  mobile: string | null;
  email: string | null;
  // Every distinct number, mobile first.
  phones: ContactPhone[];
  capabilityTags: CapabilityTag[];
  // Primary first, then by name.
  units: UnitAssignment[];
};

// One item in a page from the sync endpoint. An upsert is always the whole record: a
// missing optional field or list means it's empty. Deletions arrive as tombstones.
export type RemoteContact =
  | {
      id: string;
      deleted?: false;
      firstName: string;
      lastName: string;
      preferredName?: string | null;
      memberNumber?: string | null;
      locationId?: string | null;
      unit?: string | null;
      email?: string | null;
      mobile?: string | null;
      phones?: ContactPhone[];
      capabilityTags?: CapabilityTag[];
      units?: UnitAssignment[];
      updatedAt?: number;
    }
  | { id: string; deleted: true };

// A contact added by hand, as the sync sends it: a unit's (`locationId`) or statewide
// (no `locationId`). Optional fields are left out when empty.
export type RemoteSharedContact = {
  id: string;
  locationId?: string;
  name: string;
  description?: string;
  phone?: string;
  phoneCanSms: boolean;
  email?: string;
  updatedAt: number;
};

export type SyncPage = {
  contacts: RemoteContact[];
  // Present only when the unit list changed since the cursor: then it's every enabled
  // unit, by name, and replaces what's stored. Always on a full sync's first page.
  units?: DirectoryUnit[];
  // Present only when the member's shared contacts changed since the cursor: then it's
  // all of them (statewide, and their units'), by name, and replaces what's stored.
  // Always on a full sync's first page.
  sharedContacts?: RemoteSharedContact[];
  nextCursor: string;
  hasMore: boolean;
  // Live contacts, on a full sync's first page only, for progress display.
  total?: number;
};

export function displayName(c: Pick<Contact, 'firstName' | 'lastName' | 'preferredName'>): string {
  return `${c.preferredName || c.firstName} ${c.lastName}`.trim();
}

// What to show under a member's name, such as "Unit Commander": their first rank, else
// role, else staff position, primary unit first.
export function contactTitle(c: Pick<Contact, 'units'>): string | null {
  for (const key of ['ranks', 'roles', 'positions'] as const) {
    for (const u of c.units) {
      const first = u[key]?.find(Boolean);
      if (first) return first;
    }
  }
  return null;
}

// Whether the member's record comes from the SES directory, rather than being one only
// SESLogin knows. Only directory records carry unit assignments.
export function syncedFromSes(c: Pick<Contact, 'units'>): boolean {
  return c.units.length > 0;
}

// The ids of the SESLogin units a member belongs to: their primary unit and any others.
export function contactLocationIds(c: Pick<Contact, 'locationId' | 'units'>): string[] {
  const ids = new Set<string>();
  if (c.locationId) ids.add(c.locationId);
  for (const u of c.units) if (u.locationId) ids.add(u.locationId);
  return [...ids];
}
