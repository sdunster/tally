import { GraphQLRequestError } from '@/api/graphql';
import type { OnCallApi, OnCallPerson, OnCallRole, OnCallRoleInput } from '@/oncall/types';

import { partyKey, sameParties } from '@/parties/logic';

import { checkDocumentIds, mockLinkedDocuments } from './linkeddocuments';
import { checkNoteIds, mockLinkedNotes } from './linkednotes';
import { mockNoteIdByTitle } from './notes';
import { mockCheckParties, mockMember, mockResolve, mockShowParties } from './parties';

// An in-memory stand-in for the On Call API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server, so
// the screens can be tried without one. People are the mock contacts (m1, m2, …), so
// their phone and email show. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

let nextId = 1;
const id = () => `mock-role-${nextId++}`;

// Who is in each role, as saved.
type Row = Omit<OnCallRole, 'primary' | 'secondaries' | 'notes' | 'documents'> & {
  primarySaved: OnCallPerson | null;
  secondariesSaved: OnCallPerson[];
};
const rows: Row[] = [];

const now = () => Math.floor(Date.now() / 1000);

function present(r: Row): OnCallRole {
  const { primarySaved, secondariesSaved, ...rest } = r;
  return {
    ...rest,
    primary: primarySaved ? mockResolve(primarySaved) : null,
    secondaries: mockShowParties(secondariesSaved),
    notes: mockLinkedNotes(r.noteIds),
    documents: mockLinkedDocuments(r.documentIds),
  };
}

// The validated fields; `noteIds` is checked apart, against the role's unit. `before` is
// everyone in the role before this save, who may stay even if deleted since.
function check(
  input: OnCallRoleInput,
  before: OnCallPerson[],
): Omit<
  Row,
  'id' | 'locationId' | 'noteIds' | 'documentIds' | 'membersChangedAt' | 'version' | 'updatedBy' | 'updatedAt'
> {
  const name = input.name.trim();
  if (!name) throw new GraphQLRequestError('An on-call role needs a name', 'BAD_REQUEST');
  const phone = input.phone?.trim() || null;
  if (phone && !/^[+(\d][\d ()-]*$/.test(phone)) {
    throw new GraphQLRequestError('A phone number can only have digits, spaces, ( ) - and a leading +', 'BAD_REQUEST');
  }
  const primary = input.primary;
  const others = input.secondaries.filter((p) => !primary || partyKey(p) !== partyKey(primary));
  if (!primary && others.length) {
    throw new GraphQLRequestError('Choose who is primary before adding anyone else to the role', 'BAD_REQUEST');
  }
  const secondaries = mockCheckParties(
    others,
    before,
    20,
    'An on-call role can have at most 20 people besides the primary',
  );
  if (primary) mockCheckParties([primary], before, 1, '');
  return {
    name,
    description: input.description.trim() ? input.description : '',
    phone,
    primarySaved: primary,
    secondariesSaved: secondaries,
  };
}

// A seeded role; people are mock contacts by person ID.
function seed(
  locationId: string,
  {
    primaryId,
    secondaryIds,
    ...input
  }: Omit<OnCallRoleInput, 'primary' | 'secondaries'> & {
    primaryId: string | null;
    secondaryIds: string[];
  },
  hoursAgo: number,
) {
  const at = now() - hoursAgo * 3600;
  const primary = primaryId ? mockMember(primaryId) : null;
  rows.push({
    id: id(),
    locationId,
    ...check(
      {
        ...input,
        primary,
        secondaries: secondaryIds.map(mockMember).filter((p): p is OnCallPerson => p !== null),
      },
      [],
    ),
    noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
    documentIds: checkDocumentIds(input.documentIds, [], locationId, input.noteIds?.length ?? 0) ?? [],
    membersChangedAt: primary ? at : null,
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
    primaryId: 'm3',
    secondaryIds: ['m7'],
    noteIds: [mockNoteIdByTitle('Radio channels')],
  },
  50,
);
seed(
  'kiama',
  {
    name: 'Duty Incident Commander',
    description: 'Runs any incident the unit takes on this week.',
    phone: null,
    primaryId: 'm1',
    secondaryIds: ['m2'],
  },
  50,
);
seed('kiama', { name: 'Duty Storm Team Leader', description: '', phone: null, primaryId: null, secondaryIds: [] }, 200);

const delay = () => new Promise((r) => setTimeout(r, 150));

function find(roleId: string): Row {
  const row = rows.find((r) => r.id === roleId);
  if (!row) throw new GraphQLRequestError(`On-call role with ID ${roleId} missing`, 'NOT_FOUND');
  return row;
}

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
      ...check(input, []),
      noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
      documentIds: checkDocumentIds(input.documentIds, [], locationId, input.noteIds?.length ?? 0) ?? [],
      membersChangedAt: input.primary ? at : null,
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
    const before = [...(row.primarySaved ? [row.primarySaved] : []), ...row.secondariesSaved];
    const next = check(input, before);
    const unchanged =
      sameParties(next.primarySaved ? [next.primarySaved] : [], row.primarySaved ? [row.primarySaved] : []) &&
      sameParties(next.secondariesSaved, row.secondariesSaved);
    Object.assign(row, {
      ...next,
      noteIds: checkNoteIds(input.noteIds, row.noteIds, row.locationId) ?? row.noteIds,
      documentIds:
        checkDocumentIds(input.documentIds, row.documentIds, row.locationId, (input.noteIds ?? row.noteIds).length) ??
        row.documentIds,
      membersChangedAt: !next.primarySaved ? null : unchanged ? row.membersChangedAt : now(),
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
