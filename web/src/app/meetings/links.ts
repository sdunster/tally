/** What a topic can link, by the field holding the IDs. */
export const LINK_FIELDS = [
  "taskIds",
  "equipmentIds",
  "onCallRoleIds",
  "calendarEventIds",
  "reservationIds",
  "photoAssetIds",
  "noteIds",
  "documentIds",
] as const;

export type LinkField = (typeof LINK_FIELDS)[number];

/** IDs by field, in the order shown. The API keeps the ID of something since deleted. */
export type LinkIds = Record<LinkField, readonly string[]>;

/** The API's limit for each field (notes and documents share one). */
export const MAX_LINKS = 10;
