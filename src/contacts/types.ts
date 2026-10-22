// A contact as stored locally and shown in the UI.
export type Contact = {
  id: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  memberNumber: string | null;
  locationId: string | null;
  unit: string | null;
  role: string | null;
  mobile: string | null;
  email: string | null;
};

// One item in a page from the contacts sync endpoint. Deletions arrive as tombstones.
export type RemoteContact = (Contact & { deleted?: false; updatedAt: number }) | { id: string; deleted: true };

export type SyncPage = {
  contacts: RemoteContact[];
  nextCursor: string;
  hasMore: boolean;
  // Rough number of contacts the full sync will deliver, for progress display.
  total?: number;
};

export function displayName(c: Pick<Contact, 'firstName' | 'lastName' | 'preferredName'>): string {
  return `${c.preferredName || c.firstName} ${c.lastName}`.trim();
}
