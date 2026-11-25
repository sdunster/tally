// Mirrors the API's Checklists GraphQL types. Times are Unix seconds.

export type ChecklistLocation = { id: string; name: string };

// A list of things to check that a unit's members define, such as a vehicle pre-start.
export type Checklist = {
  id: string;
  name: string;
  description: string | null;
  locationId: string;
  // What to check, one line each, in order. Never empty.
  items: string[];
  version: number;
  createdBy: string | null;
  updatedAt: number;
  updatedBy: string | null;
};

// The editable fields of a checklist. Every field is sent on save, so null clears the description.
export type ChecklistInput = {
  name: string;
  description: string | null;
  items: string[];
};

export type ChecklistsApi = {
  checklists(locationId: string): Promise<Checklist[]>;
  checklist(id: string): Promise<Checklist | null>;
  createChecklist(locationId: string, input: ChecklistInput): Promise<Checklist>;
  updateChecklist(id: string, expectedVersion: number, input: ChecklistInput): Promise<Checklist>;
  deleteChecklist(id: string): Promise<void>;
};
