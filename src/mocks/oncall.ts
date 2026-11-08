import { GraphQLRequestError } from '@/api/graphql';
import type { OnCallApi, OnCallPerson, OnCallRole, OnCallRoleInput } from '@/oncall/types';

import { mockContact } from './contacts';
import { checkNoteIds, mockLinkedNotes } from './linkednotes';
import { mockNoteIdByTitle } from './notes';

// An in-memory stand-in for SESLogin's On Call API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server (see SESLogin's api/README.md "On Call"), so
// the screens can be tried without one. People are the mock contacts (m1, m2, …), so
// their phone and email show. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

let nextId = 1;
const id = () => `mock-role-${nextId++}`;

type Row = Omit<OnCallRole, 'primary' | 'secondaries' | 'notes'> & {
  primaryPersonId: string | null;
  secondaryPersonIds: string[];
};
const rows: Row[] = [];

const now = () => Math.floor(Date.now() / 1000);

function person(personId: string): OnCallPerson | null {
  const c = mockContact(personId);
  return c ? { id: c.id, firstName: c.preferredName || c.firstName, lastName: c.lastName } : null;
}

function present(r: Row): OnCallRole {
  const { primaryPersonId, secondaryPersonIds, ...rest } = r;
  const secondaries = secondaryPersonIds
    .map(person)
    .filter((p): p is OnCallPerson => p != null)
    .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName));
  return {
    ...rest,
    primary: primaryPersonId ? person(primaryPersonId) : null,
    secondaries,
    notes: mockLinkedNotes(r.noteIds),
  };
}

// The validated fields; `noteIds` is checked apart, against the role's unit.
function check(input: OnCallRoleInput): Omit<OnCallRoleInput, 'noteIds'> {
  const name = input.name.trim();
  if (!name) throw new GraphQLRequestError('An on-call role needs a name', 'BAD_REQUEST');
  const phone = input.phone?.trim() || null;
  if (phone && !/^[+(\d][\d ()-]*$/.test(phone)) {
    throw new GraphQLRequestError('A phone number can only have digits, spaces, ( ) - and a leading +', 'BAD_REQUEST');
  }
  const secondaryPersonIds = [...new Set(input.secondaryPersonIds)].filter((p) => p !== input.primaryPersonId);
  if (!input.primaryPersonId && secondaryPersonIds.length) {
    throw new GraphQLRequestError('Choose who is primary before adding anyone else to the role', 'BAD_REQUEST');
  }
  for (const p of [input.primaryPersonId, ...secondaryPersonIds]) {
    if (p && !mockContact(p)) throw new GraphQLRequestError(`Person with ID ${p} missing`, 'NOT_FOUND');
  }
  return {
    name,
    description: input.description.trim() ? input.description : '',
    phone,
    primaryPersonId: input.primaryPersonId,
    secondaryPersonIds,
  };
}

function seed(locationId: string, input: OnCallRoleInput, hoursAgo: number) {
  const at = now() - hoursAgo * 3600;
  rows.push({
    id: id(),
    locationId,
    ...check(input),
    noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
    membersChangedAt: input.primaryPersonId ? at : null,
    version: 1,
    updatedBy: 'sam.lee@example.com',
    updatedAt: at,
  });
}

seed(
  'kiama',
  {
    name: 'Duty Officer',
    description: 'First point of contact for requests for assistance. The duty phone diverts to whoever is on.',
    phone: '0400 111 222',
    primaryPersonId: 'm3',
    secondaryPersonIds: ['m7'],
    noteIds: [mockNoteIdByTitle('Radio channels')],
  },
  50,
);
seed(
  'kiama',
  {
    name: 'Duty Incident Controller',
    description: 'Runs any incident the unit takes on this week.',
    phone: null,
    primaryPersonId: 'm1',
    secondaryPersonIds: ['m2'],
  },
  50,
);
seed(
  'kiama',
  { name: 'Duty Storm Team Leader', description: '', phone: null, primaryPersonId: null, secondaryPersonIds: [] },
  200,
);

const delay = () => new Promise((r) => setTimeout(r, 150));

function find(roleId: string): Row {
  const row = rows.find((r) => r.id === roleId);
  if (!row) throw new GraphQLRequestError(`On-call role with ID ${roleId} missing`, 'NOT_FOUND');
  return row;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export const mockOnCallApi: OnCallApi = {
  async roles(locationId) {
    await delay();
    return rows
      .filter((r) => r.locationId === locationId)
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .map(present);
  },
  async role(roleId) {
    await delay();
    const row = rows.find((r) => r.id === roleId);
    return row ? present(row) : null;
  },
  async createRole(locationId, input) {
    await delay();
    const at = now();
    const row: Row = {
      id: id(),
      locationId,
      ...check(input),
      noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
      membersChangedAt: input.primaryPersonId ? at : null,
      version: 1,
      updatedBy: null,
      updatedAt: at,
    };
    rows.push(row);
    return present(row);
  },
  async updateRole(roleId, expectedVersion, input) {
    await delay();
    const row = find(roleId);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This role was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    const next = check(input);
    const unchanged =
      next.primaryPersonId === row.primaryPersonId && sameSet(next.secondaryPersonIds, row.secondaryPersonIds);
    Object.assign(row, {
      ...next,
      noteIds: checkNoteIds(input.noteIds, row.noteIds, row.locationId) ?? row.noteIds,
      membersChangedAt: !next.primaryPersonId ? null : unchanged ? row.membersChangedAt : now(),
      version: row.version + 1,
      updatedBy: ME,
      updatedAt: now(),
    });
    return present(row);
  },
  async deleteRole(roleId) {
    await delay();
    rows.splice(rows.indexOf(find(roleId)), 1);
  },
};

// The ID of a seeded role, by name: for the mock items that link to on-call roles (see ./agendas).
export function mockRoleIdByName(name: string): string {
  const row = rows.find((r) => r.name === name);
  if (!row) throw new Error(`No mock role called ${name}`);
  return row.id;
}
