// The app's offline copy: a read-only copy of each unit's records, kept up to date by the
// API's change feed (`Query.syncRecords`). See plans/offline-sync.md.

// A kind of record the feed sends, as the API names it.
export type SyncType =
  | 'MEMBER'
  | 'SHARED_CONTACT'
  | 'CHECKLIST'
  | 'MAP_LAYER'
  | 'MAP_PIN'
  | 'EQUIPMENT'
  | 'ON_CALL_ROLE'
  | 'DOCUMENT'
  | 'DOCUMENT_FOLDER'
  | 'STOWED_ITEM';

// Whose records: a unit's ID, or `instance#<id>` for an instance's statewide shared contacts.
export type Scope = string;

export function instanceScope(instanceId: string): Scope {
  return `instance#${instanceId}`;
}

export function isInstanceScope(scope: Scope): boolean {
  return scope.startsWith('instance#');
}

// One person in one unit, as the feed sends them.
export type SyncMember = {
  id: string;
  personId: string;
  locationId: string;
  name: string;
  firstName: string;
  lastName: string;
  mobile: string | null;
  role: 'ADMIN' | 'MEMBER';
  joinedAt: number;
};

// A record as stored: its type, its ID in the feed, and the object the API returned.
export type StoredRecord = { type: SyncType; id: string; data: unknown };

export type RemovedRecord = { type: SyncType; id: string };

// One page of the feed.
export type RecordPage = {
  records: StoredRecord[];
  removed: RemovedRecord[];
  nextCursor: string;
  hasMore: boolean;
  // The last page of a snapshot: drop what the snapshot didn't send.
  snapshotComplete: boolean;
};

export type FetchRecords = (args: {
  scope: Scope;
  types: SyncType[];
  cursor: string | null;
  limit: number;
  signal?: AbortSignal;
}) => Promise<RecordPage>;

// A scope to keep, with a name to show.
export type ScopeInfo = { scope: Scope; name: string };

// What's stored about a scope's sync.
export type ScopeState = {
  scope: Scope;
  name: string;
  // The types the cursor is for, sorted and joined with commas.
  types: string;
  cursor: string | null;
  // The snapshot the stored records were last written by. A record left at an older one
  // once a snapshot completes wasn't sent by it, so it's gone.
  generation: number;
  // A snapshot in progress, writing `generation + 1`.
  snapshotting: boolean;
  lastSyncedAt: number | null;
};

// The feed's cursor can't be used: take a new snapshot.
export class CursorExpiredError extends Error {}

// The caller isn't in the unit any more: drop its records.
export class ScopeForbiddenError extends Error {}
