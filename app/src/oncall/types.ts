import type { LinkedDocument } from '@/linkeddocuments/types';
import type { LinkedNote } from '@/linkednotes/types';
import type { Party } from '@/parties/types';

// Mirrors the API's On Call GraphQL types. Timestamps are Unix seconds.

export type OnCallLocation = { id: string; name: string };

// Someone in a role: a member (whose person ID is also their contact ID, so phone and
// email come from the local contacts database), one of the unit's shared contacts, or
// free text.
export type OnCallPerson = Party;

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
  // The documents (beta) it links, like `notes`.
  documents: LinkedDocument[];
  documentIds: string[];
  version: number;
  updatedBy: string | null;
  updatedAt: number;
};

// The editable fields of a role. Every field but `noteIds` is sent on save, so null clears it.
export type OnCallRoleInput = {
  name: string;
  description: string;
  phone: string | null;
  primary: OnCallPerson | null;
  secondaries: OnCallPerson[];
  // Replaces the linked notes, in order ([] for none). Left out, they stay as they are.
  noteIds?: string[];
  documentIds?: string[];
};

export type OnCallApi = {
  // By name.
  roles(locationId: string): Promise<OnCallRole[]>;
  role(id: string): Promise<OnCallRole | null>;
  createRole(locationId: string, input: OnCallRoleInput): Promise<OnCallRole>;
  updateRole(id: string, expectedVersion: number, input: OnCallRoleInput): Promise<OnCallRole>;
  deleteRole(id: string): Promise<void>;
};

export function personName(p: Pick<OnCallPerson, 'name'>): string {
  return p.name;
}
