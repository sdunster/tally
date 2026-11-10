import type { LinkedNote } from '@/linkednotes/types';

// Mirrors SESLogin's On Call GraphQL types. Timestamps are Unix seconds.

export type OnCallLocation = { id: string; name: string };

// Someone in a role. `id` is their SESLogin person ID, which is also their contact ID,
// so phone and email come from the local contacts database.
export type OnCallPerson = { id: string; firstName: string; lastName: string };

export type OnCallRole = {
  id: string;
  name: string;
  // Plain text; empty when there is none.
  description: string;
  // A number that reaches whoever holds the role, e.g. a diverted duty phone.
  phone: string | null;
  locationId: string;
  primary: OnCallPerson | null;
  // Everyone else in the role, by name.
  secondaries: OnCallPerson[];
  // When the people in the role last changed; null while nobody is in it.
  membersChangedAt: number | null;
  // Linked notes of the unit, in order, by title; ones deleted since are left out of `notes`
  // but stay in `noteIds`.
  notes: LinkedNote[];
  noteIds: string[];
  version: number;
  updatedBy: string | null;
  updatedAt: number;
};

// The editable fields of a role. Every field but `noteIds` is sent on save, so null clears it.
export type OnCallRoleInput = {
  name: string;
  description: string;
  phone: string | null;
  primaryPersonId: string | null;
  secondaryPersonIds: string[];
  // Replaces the linked notes, in order ([] for none). Left out, they stay as they are.
  noteIds?: string[];
};

export type OnCallApi = {
  // By name.
  roles(locationId: string): Promise<OnCallRole[]>;
  role(id: string): Promise<OnCallRole | null>;
  createRole(locationId: string, input: OnCallRoleInput): Promise<OnCallRole>;
  updateRole(id: string, expectedVersion: number, input: OnCallRoleInput): Promise<OnCallRole>;
  deleteRole(id: string): Promise<void>;
};

export function personName(p: Pick<OnCallPerson, 'firstName' | 'lastName'>): string {
  return `${p.firstName} ${p.lastName}`.trim();
}
