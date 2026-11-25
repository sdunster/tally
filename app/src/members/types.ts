// A unit's people, for its Admins. Mirrors the API's `TallyLocation.members`,
// `pendingInvites` and `joinRequests` (see api/src/graphql/membership.rs). Timestamps are
// Unix seconds.

export type Role = 'ADMIN' | 'MEMBER';

export type Member = { personId: string; name: string; role: Role };

export type PendingInvite = { id: string; email: string; role: Role; createdAt: number; expiresAt: number };

// Someone waiting for an Admin to let them in.
export type JoinRequest = { personId: string; name: string; email: string; createdAt: number };

// One of a unit's own shared contacts, as the person picker lists it.
export type UnitContact = { id: string; name: string };

export type Pickable = { members: Member[]; contacts: UnitContact[] };

export type MembersData = { members: Member[]; invites: PendingInvite[]; requests: JoinRequest[] };

// A join code to show as a QR code.
export type JoinCode = { url: string; expiresAt: number };

export type MembersApi = {
  // Whether the user is an Admin of the unit. False when the server can't say.
  viewerIsAdmin(locationId: string): Promise<boolean>;
  // How many join requests wait on the unit.
  requestCount(locationId: string): Promise<number>;
  // Who can be put on the unit's tasks, roles, reservations and agenda topics: its members
  // and its own shared contacts. Any member of the unit may ask, unlike `load`.
  pickable(locationId: string): Promise<Pickable>;
  load(locationId: string): Promise<MembersData>;
  approve(locationId: string, personId: string): Promise<void>;
  decline(locationId: string, personId: string): Promise<void>;
  setRole(locationId: string, personId: string, role: Role): Promise<void>;
  remove(locationId: string, personId: string): Promise<void>;
  invite(locationId: string, email: string, role: Role): Promise<void>;
  revokeInvite(id: string): Promise<void>;
  // Valid for 30 minutes; many may be live at once.
  createJoinCode(locationId: string): Promise<JoinCode>;
};
