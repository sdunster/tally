// A record's change history, as the API's `history` field gives it (`ChangeEvent`).

// The kinds of record that have a history screen, by the API's `entityType`.
export type HistoryEntityType =
  | 'task'
  | 'note'
  | 'document'
  | 'map_pin'
  | 'equipment'
  | 'equipment_reservation'
  | 'calendar_event'
  | 'meeting'
  | 'agenda_item'
  | 'checklist'
  | 'on_call_role'
  | 'shared_contact';

// One field's value before and after, as JSON text; null when it wasn't set.
export type FieldChange = { field: string; before: string | null; after: string | null };

// Someone or something a change names by ID, with its name (null when gone).
export type NamedId = { id: string; name: string | null };

export type ChangeEvent = {
  id: string;
  // Unix seconds.
  at: number;
  entityType: string;
  // `created`, `updated`, `deleted`, `restored`, or a record type's own (`completed`, …).
  action: string;
  label: string;
  changes: FieldChange[];
  comment: string | null;
  // Null for Tally itself, or someone who has since left.
  actorName: string | null;
  isSystem: boolean;
  // `tally-app`, `tally-web`, `mcp`, `dev`, or null.
  via: string | null;
  people: NamedId[];
  references: NamedId[];
};

export type HistoryApi = {
  // A record's changes, oldest first; null when the record is gone or out of reach.
  get(entityType: HistoryEntityType, id: string): Promise<ChangeEvent[] | null>;
};
