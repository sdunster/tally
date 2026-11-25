import { GraphQLRequestError } from '@/api/graphql';
import { contactParty, memberParty, partyKey } from '@/parties/logic';
import type { Party } from '@/parties/types';

import { mockContact } from './contacts';

// How the in-memory mocks resolve and check parties, as the server does: a member must be
// a known person and a contact one of the unit's own; free text is kept as written.

// The mock member, as the tasks and reservations mocks have them.
export const MOCK_ME = memberParty('mock-me', 'Alex Morgan');

// The unit's own shared contacts, as the person picker lists them.
export const MOCK_UNIT_CONTACTS = [
  { id: 'sc-duty', name: 'Duty Officer phone' },
  { id: 'sc-council', name: 'Kiama Council' },
];

// A member by person ID, with their current name; null for someone unknown.
export function mockMember(personId: string): Party | null {
  if (personId === MOCK_ME.id) return MOCK_ME;
  const c = mockContact(personId);
  return c ? memberParty(c.id, `${c.preferredName || c.firstName} ${c.lastName}`.trim()) : null;
}

// `p` as the server would show it now: a member or contact with its current name, or null
// when it no longer exists.
export function mockResolve(p: Party): Party | null {
  if (p.kind === 'MEMBER') return mockMember(p.id!);
  if (p.kind === 'CONTACT') {
    const c = MOCK_UNIT_CONTACTS.find((k) => k.id === p.id);
    return c ? contactParty(c.id, c.name) : null;
  }
  return p;
}

// `list` with repeats dropped, checked as the server checks it: at most `max`, and each
// one not already there (`already`) must exist.
export function mockCheckParties(list: Party[], already: Party[], max: number, tooMany: string): Party[] {
  const seen = new Set<string>();
  const kept = list.filter((p) => !seen.has(partyKey(p)) && seen.add(partyKey(p)));
  if (kept.length > max) throw new GraphQLRequestError(tooMany, 'BAD_REQUEST');
  const known = new Set(already.map(partyKey));
  const missing = kept.find((p) => !known.has(partyKey(p)) && !mockResolve(p));
  if (missing) throw new GraphQLRequestError(`${missing.kind} with ID ${missing.id} missing`, 'NOT_FOUND');
  return kept;
}

// The live parties of a stored list, as the API's lists show them: members, then
// contacts, by name, then texts as written.
export function mockShowParties(list: Party[]): Party[] {
  const live = list.map(mockResolve).filter((p): p is Party => p !== null);
  const order = { MEMBER: 0, CONTACT: 1, TEXT: 2 } as const;
  return live.sort((a, b) => order[a.kind] - order[b.kind] || (a.kind === 'TEXT' ? 0 : a.name.localeCompare(b.name)));
}
