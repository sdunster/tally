// Mirrors the parts of SESLogin's self sign-in GraphQL types that Tally uses.
// Times are Unix seconds.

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

// One person signed in at the member's home unit, guests included.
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
  // The member's home unit; sign-ins happen here.
  location: { id: string; name: string };
  // The open period at the home unit, or null when signed out.
  openPeriod: SignInPeriod | null;
  // Everyone signed in at the home unit, oldest sign-in first.
  whosHere: WhosHereEntry[];
};

export type SignOutInput = {
  id: string;
  expectedVersion: number;
  startTime: number;
  endTime: number;
  categoryId: string;
};

export type SignInApi = {
  // Null when the account isn't linked to a member. Includes the unit's "Who's here" list.
  status(): Promise<SignInStatus | null>;
  // Costs server reads, so only asked for when the category picker opens.
  quickPick(): Promise<QuickPick | null>;
  categories(): Promise<SignInCategory[]>;
  signIn(): Promise<SignInPeriod>;
  signOut(input: SignOutInput): Promise<SignInPeriod>;
};
