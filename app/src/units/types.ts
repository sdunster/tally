export type Unit = { id: string; name: string };

// A unit the user belongs to, and whether they're an Admin of it.
export type Membership = Unit & { isAdmin: boolean };

export type UnitsApi = {
  // Every unit the user can access, by name, the units they belong to (with their role),
  // the linked member's own unit if there is one, and whether the user is a super user
  // (who can access every unit).
  units(): Promise<{ units: Unit[]; memberships: Membership[]; primaryUnitId: string | null; isSuper: boolean }>;
};
