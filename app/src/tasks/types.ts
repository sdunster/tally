import type { LinkedDocument } from '@/linkeddocuments/types';
import type { LinkedNote } from '@/linkednotes/types';
import type { Party } from '@/parties/types';
import type { Asset } from '@/uploads/types';

// Mirrors the API's Tasks GraphQL types. Dates are Sydney-local days, `YYYY-MM-DD`.

export type TaskView = 'DUE' | 'SCHEDULED';

export type RecurrenceUnit = 'DAYS' | 'WEEKS';

export type Recurrence = { every: number; unit: RecurrenceUnit };

export type TaskLocation = { id: string; name: string };

export type TaskList = { id: string; name: string; locationId: string };

export type Task = {
  id: string;
  title: string;
  description: string | null;
  locationId: string;
  list: { id: string; name: string } | null;
  dueDate: string | null;
  showDate: string;
  overdue: boolean;
  overdueFrom: string | null;
  recurrence: Recurrence | null;
  // The members it's assigned to, by person ID, deleted ones included.
  assigneeIds: string[];
  // Everyone it's assigned to (members, unit contacts and free text), deleted members and
  // contacts left out; empty when it's the whole unit's. The API's `assigneeParties`.
  assignees: Party[];
  // Whether you're one of them.
  assignedToViewer: boolean;
  // Attached photos (at most 10), in order. Their URLs may be relative: see resolveApiUrl.
  photos: Asset[];
  photoAssetIds: string[];
  // Linked notes of the unit, in order, by title; ones deleted since are left out of `notes`
  // but stay in `noteIds`.
  notes: LinkedNote[];
  noteIds: string[];
  // The documents (beta) it links, like `notes`.
  documents: LinkedDocument[];
  documentIds: string[];
  open: boolean;
  version: number;
  createdBy: string | null;
  lastCompletedAt: number | null;
  lastCompletedBy: string | null;
  // When a task that doesn't repeat was completed, and by whom; null while it's open.
  completedAt: number | null;
  completedBy: string | null;
};

// The editable fields of a task. Every field is sent on save, so null clears it.
export type TaskInput = {
  title: string;
  description: string | null;
  listId: string | null;
  dueDate: string | null;
  recurrence: Recurrence | null;
  // Replaces who it's assigned to ([] for nobody). Left out, an edit keeps it as it was,
  // deleted members included.
  assignees?: Party[];
  // Replaces the attached photos, in order ([] for none). Left out, they stay as they are.
  photoAssetIds?: string[];
  // Replaces the linked notes, in order ([] for none). Left out, they stay as they are.
  noteIds?: string[];
  documentIds?: string[];
};

export type TasksApi = {
  taskLists(locationId: string): Promise<TaskList[]>;
  tasks(locationId: string, view: TaskView, listId: string | null): Promise<Task[]>;
  task(id: string): Promise<Task | null>;
  createTask(locationId: string, input: TaskInput): Promise<Task>;
  updateTask(id: string, expectedVersion: number, input: TaskInput): Promise<Task>;
  completeTask(id: string, expectedVersion: number): Promise<Task>;
  deleteTask(id: string): Promise<void>;
  createTaskList(locationId: string, name: string): Promise<TaskList>;
  renameTaskList(id: string, name: string): Promise<TaskList>;
  deleteTaskList(id: string): Promise<void>;
};
