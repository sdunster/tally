// Mirrors SESLogin's SOP notes GraphQL types: one of a unit's notes per "place" (a tool, or
// part of one), holding the unit's standard operating procedure for it.

// SESLogin's `SopPlace` enum. A newer SESLogin may send places this build doesn't know, so
// the type stays open and anything unrecognised is ignored (see PLACES in ./logic).
export type SopPlace =
  | 'ON_CALL'
  | 'EQUIPMENT'
  | 'EQUIPMENT_BORROWING'
  | 'TASKS'
  | 'CALENDAR'
  | 'MAP'
  | 'RESERVATIONS'
  | 'NOTES'
  | 'PHOTOS'
  | (string & {});

export type SopNote = {
  place: SopPlace;
  noteId: string;
  // The linked note. Places whose note has been deleted are left out by SESLogin.
  note: { id: string; title: string; content: string };
};

export type SopNotesApi = {
  // The unit's linked places, in SESLogin's fixed order.
  list(locationId: string): Promise<SopNote[]>;
  // Links a note to a place, or unlinks it with a null noteId. Returns the unit's new list.
  set(locationId: string, place: SopPlace, noteId: string | null): Promise<SopNote[]>;
};
