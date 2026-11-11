// Mirrors the parts of SESLogin's self sign-in GraphQL types that Tally uses.
// Times are Unix seconds.

import type { Unit } from '@/units/types';

export type SignInCategory = {
  id: string;
  name: string;
  enabled: boolean;
  groupName: string | null;
  shortName: string | null;
  // The file stem of one of the bundled icons, e.g. "aiims".
  icon: string | null;
};

export type SignInPeriod = {
  id: string;
  version: number;
  startTime: number;
  endTime: number | null;
};

type RecentCategory = { category: SignInCategory };

export type QuickPick = {
  personCategories: RecentCategory[];
  locationCategories: RecentCategory[];
};

// One person signed in at the unit, guests included.
export type WhosHereEntry = {
  // The period id.
  id: string;
  name: string;
  guest: boolean;
  startTime: number;
  // The signed-in member's own entry.
  isMe: boolean;
};

export type SignInStatus = {
  person: { id: string; firstName: string; lastName: string };
  // The unit this status is for: the member's primary unit unless another was asked for.
  location: { id: string; name: string };
  // The open period at that unit, or null when signed out there.
  openPeriod: SignInPeriod | null;
  // Everyone signed in at that unit, oldest sign-in first.
  whosHere: WhosHereEntry[];
};

export type SignOutInput = {
  id: string;
  expectedVersion: number;
  startTime: number;
  endTime: number;
  categoryId: string;
};

// Each call that takes a `locationId` acts at that unit, which must be one the member can
// use in Tally, or at their primary unit when it is null.
export type SignInApi = {
  // Null when the account isn't linked to a member. Includes the unit's "Who's here" list.
  status(locationId: string | null): Promise<SignInStatus | null>;
  // Costs server reads, so only asked for when the category picker opens.
  quickPick(locationId: string | null): Promise<QuickPick | null>;
  categories(): Promise<SignInCategory[]>;
  signIn(locationId: string | null): Promise<SignInPeriod>;
  signOut(input: SignOutInput): Promise<SignInPeriod>;
  // The units the member can sign in at, by name, and their home unit. SESLogin's own, which on Tally's API is the
  // only place their IDs mean anything.
  units(): Promise<{ units: Unit[]; primaryUnitId: string | null }>;
};
