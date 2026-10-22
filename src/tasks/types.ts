// Mirrors SESLogin's Tasks GraphQL types. Dates are Sydney-local days, `YYYY-MM-DD`.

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
  open: boolean;
  version: number;
  createdBy: string | null;
  lastCompletedAt: number | null;
  lastCompletedBy: string | null;
};

// The editable fields of a task. Every field is sent on save, so null clears it.
export type TaskInput = {
  title: string;
  description: string | null;
  listId: string | null;
  dueDate: string | null;
  recurrence: Recurrence | null;
};

export type TasksApi = {
  locations(): Promise<TaskLocation[]>;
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
