// Mirrors the API's Availability GraphQL types (see api/src/graphql/availability.rs).
// Dates are calendar days as `YYYY-MM-DD`; timestamps are Unix seconds.

export type AvailabilityStatus = 'AVAILABLE' | 'IF_NEEDED' | 'UNAVAILABLE';

// A date is answered in two parts.
export type Part = 'day' | 'night';

export type AvailabilityLocation = { id: string; name: string };

export type AvailabilityMember = { personId: string; name: string };

// What a member says about one date: null for a part they haven't answered.
export type AvailabilityAnswer = {
  day: AvailabilityStatus | null;
  night: AvailabilityStatus | null;
  // One line, such as "after 2pm"; empty when there is none.
  note: string;
};

// A member's answer for one date. Members who haven't answered have none.
export type AvailabilityEntry = AvailabilityAnswer & {
  personId: string;
  name: string;
  isMine: boolean;
  date: string;
  updatedAt: number;
};

export type AvailabilityData = {
  // Everyone at the unit, by name.
  members: AvailabilityMember[];
  // By date, then name.
  entries: AvailabilityEntry[];
  // Admins can ask the unit for its availability.
  viewerIsAdmin: boolean;
};

export type AvailabilityApi = {
  // The unit's members and their answers for the dates `from` to `to`, both inclusive.
  load(locationId: string, from: string, to: string): Promise<AvailabilityData>;
  // Replaces your answer for a date. An answer with nothing in it takes yours back.
  setMine(locationId: string, date: string, answer: AvailabilityAnswer): Promise<AvailabilityEntry>;
  // Notifies the members who haven't answered for a date. Resolves to how many were asked. Admins only.
  request(locationId: string, date: string): Promise<number>;
};
