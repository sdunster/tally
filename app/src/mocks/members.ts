import { GraphQLRequestError } from '@/api/graphql';
import type { JoinRequest, Member, MembersApi, PendingInvite } from '@/members/types';

import { MOCK_UNIT_CONTACTS } from './parties';

// An in-memory stand-in for the members API, used with EXPO_PUBLIC_MOCK_AUTH=1. The mock
// member is an Admin of the first unit only. Like the server, the last Admin can't be
// removed or demoted. State lasts until the app reloads.

const delay = () => new Promise((resolve) => setTimeout(resolve, 200));
const now = () => Math.floor(Date.now() / 1000);
const DAY = 86400;
const ADMIN_UNIT = 'kiama';

let members: Member[] = [
  { personId: 'mock-person', name: 'Alex Morgan', role: 'ADMIN' },
  { personId: 'm2', name: 'Sam Smith', role: 'MEMBER' },
  { personId: 'm3', name: 'Priya Nair', role: 'MEMBER' },
];
let invites: PendingInvite[] = [
  { id: 'i1', email: 'jo.lee@example.com', role: 'MEMBER', createdAt: now() - DAY, expiresAt: now() + 13 * DAY },
];
let requests: JoinRequest[] = [
  { personId: 'r1', name: 'Taylor Brown', email: 'taylor.brown@ses.nsw.gov.au', createdAt: now() - 3600 },
  { personId: 'r2', name: 'Chris Wong', email: 'chris.wong@member.ses.nsw.gov.au', createdAt: now() - 600 },
];
let codes = 0;

function lastAdmin(personId: string): boolean {
  const admins = members.filter((m) => m.role === 'ADMIN');
  return admins.length === 1 && admins[0].personId === personId;
}

export const mockMembersApi: MembersApi = {
  async viewerIsAdmin(locationId) {
    await delay();
    return locationId === ADMIN_UNIT;
  },

  async requestCount() {
    await delay();
    return requests.length;
  },

  async pickable() {
    await delay();
    return {
      members: [...members].sort((a, b) => a.name.localeCompare(b.name)),
      contacts: MOCK_UNIT_CONTACTS,
    };
  },

  async load() {
    await delay();
    return { members: [...members], invites: [...invites], requests: [...requests] };
  },

  async approve(_locationId, personId) {
    await delay();
    const request = requests.find((r) => r.personId === personId);
    if (!request) throw new GraphQLRequestError('Join request missing', 'NOT_FOUND');
    requests = requests.filter((r) => r !== request);
    members.push({ personId, name: request.name, role: 'MEMBER' });
  },

  async decline(_locationId, personId) {
    await delay();
    requests = requests.filter((r) => r.personId !== personId);
  },

  async setRole(_locationId, personId, role) {
    await delay();
    if (role === 'MEMBER' && lastAdmin(personId)) {
      throw new GraphQLRequestError('A location needs at least one admin', 'BAD_REQUEST');
    }
    members = members.map((m) => (m.personId === personId ? { ...m, role } : m));
  },

  async remove(_locationId, personId) {
    await delay();
    if (lastAdmin(personId)) throw new GraphQLRequestError('A location needs at least one admin', 'BAD_REQUEST');
    members = members.filter((m) => m.personId !== personId);
  },

  async invite(_locationId, email, role) {
    await delay();
    invites = [
      ...invites.filter((i) => i.email !== email),
      { id: `i-${Date.now()}`, email, role, createdAt: now(), expiresAt: now() + 14 * DAY },
    ];
  },

  async revokeInvite(id) {
    await delay();
    invites = invites.filter((i) => i.id !== id);
  },

  async createJoinCode() {
    await delay();
    codes += 1;
    return { url: `https://tally.sdunster.com/join#mock-join-code-${codes}`, expiresAt: now() + 30 * 60 };
  },
};
