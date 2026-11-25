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

export type RunState = 'IN_PROGRESS' | 'FINISHED';

// One item of a run, with who checked it and when.
export type ChecklistRunItem = {
  // Its place in the run, from 0.
  index: number;
  text: string;
  checked: boolean;
  checkedAt: number | null;
  checkedBy: string | null;
};

// One time through a checklist, as lists show it. Its name is the checklist's when the
// run started.
export type ChecklistRunSummary = {
  id: string;
  checklistId: string;
  name: string;
  locationId: string;
  itemCount: number;
  checkedCount: number;
  startedAt: number;
  startedBy: string | null;
  // Once finished a run can't be changed.
  finished: boolean;
  finishedAt: number | null;
  finishedBy: string | null;
};

export type ChecklistRun = ChecklistRunSummary & { items: ChecklistRunItem[] };

// Which runs to list: one checklist's, and for finished ones a page of them.
export type RunsFilter = { checklistId?: string; startedBefore?: number; limit?: number };

export type ChecklistsApi = {
  checklists(locationId: string): Promise<Checklist[]>;
  checklist(id: string): Promise<Checklist | null>;
  createChecklist(locationId: string, input: ChecklistInput): Promise<Checklist>;
  updateChecklist(id: string, expectedVersion: number, input: ChecklistInput): Promise<Checklist>;
  deleteChecklist(id: string): Promise<void>;
  // Most recently started first.
  runs(locationId: string, state: RunState, filter?: RunsFilter): Promise<ChecklistRunSummary[]>;
  run(id: string): Promise<ChecklistRun | null>;
  startChecklist(checklistId: string): Promise<ChecklistRun>;
  setRunItem(id: string, index: number, checked: boolean): Promise<ChecklistRun>;
  finishRun(id: string): Promise<ChecklistRun>;
  deleteRun(id: string): Promise<void>;
};
