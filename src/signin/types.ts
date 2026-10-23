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

export type SignInStatus = {
  person: { id: string; firstName: string; lastName: string };
  // The member's home unit; sign-ins happen here.
  location: { id: string; name: string };
  // The open period at the home unit, or null when signed out.
  openPeriod: SignInPeriod | null;
};

export type SignOutInput = {
  id: string;
  expectedVersion: number;
  startTime: number;
  endTime: number;
  categoryId: string;
};

export type SignInApi = {
  // Null when the account isn't linked to a member.
  status(): Promise<SignInStatus | null>;
  // Costs server reads, so only asked for when the category picker opens.
  quickPick(): Promise<QuickPick | null>;
  categories(): Promise<SignInCategory[]>;
  signIn(): Promise<SignInPeriod>;
  signOut(input: SignOutInput): Promise<SignInPeriod>;
};
