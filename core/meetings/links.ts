// What an agenda item can link, by the field holding the IDs, and the API's limits on them.
export const LINK_FIELDS = [
  'taskIds',
  'equipmentIds',
  'onCallRoleIds',
  'calendarEventIds',
  'reservationIds',
  'photoAssetIds',
  'noteIds',
  'documentIds',
] as const;

export type LinkField = (typeof LINK_FIELDS)[number];

// IDs by field, in the order shown. The API keeps the ID of something since deleted, and
// counts it.
export type LinkLists = Record<LinkField, readonly string[]>;

// The most of each field an item can hold. Notes and documents share theirs.
export const MAX_LINKS = 10;

const NOUNS: Record<LinkField, string> = {
  taskIds: 'tasks',
  equipmentIds: 'equipment',
  onCallRoleIds: 'on-call roles',
  calendarEventIds: 'calendar items',
  reservationIds: 'reservations',
  photoAssetIds: 'photos',
  noteIds: 'notes and documents',
  documentIds: 'notes and documents',
};

export const limitMessage = (field: LinkField): string => `An item can hold at most ${MAX_LINKS} ${NOUNS[field]}.`;

// How many more an item with `links` can hold in `field`.
export function roomFor(links: LinkLists, field: LinkField): number {
  const count =
    field === 'noteIds' || field === 'documentIds'
      ? links.noteIds.length + links.documentIds.length
      : links[field].length;
  return Math.max(0, MAX_LINKS - count);
}

// The lists that change when `added` goes on an item with `links`, each ID once. Throws, with a
// message to show, if there isn't room for all of it.
export function addLinks(links: LinkLists, added: Partial<LinkLists>): Partial<Record<LinkField, string[]>> {
  const changed: Partial<Record<LinkField, string[]>> = {};
  for (const field of LINK_FIELDS) {
    for (const id of added[field] ?? []) {
      const now = { ...links, ...changed };
      if (now[field].includes(id)) continue;
      if (roomFor(now, field) === 0) throw new Error(limitMessage(field));
      changed[field] = [...now[field], id];
    }
  }
  return changed;
}
