// Every part is optional; `formatted` is the whole address on one line, for display.
export type DirectoryAddress = {
  line1?: string;
  line2?: string;
  suburb?: string;
  state?: string;
  postcode?: string;
  formatted?: string;
};

// A rescue accreditation, such as Flood Rescue. Includes rows whose status is
// "Not Applicable".
export type DirectoryAccreditation = { type: string; status?: string; number?: string; note?: string };

// A unit in the statewide directory, delivered by SESLogin's sync feed alongside the
// contacts. Zones and State Headquarters are listed too. Anything but the id and name may
// be missing: State Headquarters and a few pseudo-units have no address, phone or email,
// and some units have no position.
export type DirectoryUnit = {
  // SESLogin location id; matches contacts' `locationId`.
  id: string;
  name: string;
  // SES code, such as HOR.
  code?: string;
  address?: DirectoryAddress;
  postalAddress?: DirectoryAddress;
  latitude?: number;
  longitude?: number;
  // As the directory writes it.
  phone?: string;
  email?: string;
  // Sorted by type.
  accreditations?: DirectoryAccreditation[];
};

// The flood and storm emergency line. It isn't in the directory data.
export const FLOOD_AND_STORM_LINE = '132 500';
