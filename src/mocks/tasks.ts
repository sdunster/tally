import { GraphQLRequestError } from '@/api/graphql';
import { addDays, todaySydney } from '@/tasks/dates';
import type { Task, TaskInput, TaskList, TaskLocation, TasksApi } from '@/tasks/types';

// An in-memory stand-in for SESLogin's Tasks API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server (see SESLogin's api/README.md "Tasks"), so
// the screens can be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

const locations: TaskLocation[] = [
  { id: 'hornsby', name: 'Hornsby Unit' },
  { id: 'ku-ring-gai', name: 'Ku-ring-gai Unit' },
];

let nextId = 1;
const id = () => `mock-${nextId++}`;

const lists: TaskList[] = [
  { id: 'vehicles', name: 'Vehicles', locationId: 'hornsby' },
  { id: 'shed', name: 'Shed', locationId: 'hornsby' },
];

type Row = Omit<Task, 'overdue' | 'overdueFrom' | 'list' | 'showDate'> & { listId: string | null; createdOn: string };
const rows: Row[] = [];

function overdueFrom(r: Row): string | null {
  if (!r.dueDate) return null;
  return addDays(r.dueDate, r.recurrence?.unit === 'WEEKS' ? 7 : 1);
}

function present(r: Row): Task {
  const today = todaySydney();
  const from = overdueFrom(r);
  const list = lists.find((l) => l.id === r.listId);
  const { listId: _listId, createdOn, ...rest } = r;
  return {
    ...rest,
    showDate: r.dueDate ?? createdOn,
    overdueFrom: from,
    overdue: r.open && from !== null && today >= from,
    list: list ? { id: list.id, name: list.name } : null,
  };
}

function seed(locationId: string, input: TaskInput) {
  const today = todaySydney();
  rows.push({
    id: id(),
    locationId,
    title: input.title,
    description: input.description,
    listId: input.listId,
    dueDate: input.dueDate ?? (input.recurrence ? today : null),
    recurrence: input.recurrence,
    open: true,
    version: 1,
    createdBy: 'sam.lee@example.com',
    createdOn: today,
    lastCompletedAt: null,
    lastCompletedBy: null,
  });
}

{
  const today = todaySydney();
  seed('hornsby', {
    title: 'Check radio batteries',
    description: 'All six handhelds in the comms cupboard. Swap any below 50%.',
    listId: null,
    dueDate: addDays(today, -2),
    recurrence: null,
  });
  seed('hornsby', {
    title: 'Wash and refuel HORN 15',
    description: null,
    listId: 'vehicles',
    dueDate: addDays(today, -3),
    recurrence: { every: 1, unit: 'WEEKS' },
  });
  seed('hornsby', {
    title: 'Restock first aid kits',
    description: null,
    listId: 'shed',
    dueDate: null,
    recurrence: null,
  });
  seed('hornsby', {
    title: 'Test generator',
    description: 'Run for 15 minutes under load.',
    listId: 'shed',
    dueDate: addDays(today, 5),
    recurrence: { every: 4, unit: 'WEEKS' },
  });
  seed('hornsby', {
    title: 'Book vehicle service',
    description: null,
    listId: 'vehicles',
    dueDate: addDays(today, 12),
    recurrence: null,
  });
  seed('ku-ring-gai', {
    title: 'Clean the training room',
    description: null,
    listId: null,
    dueDate: null,
    recurrence: { every: 3, unit: 'DAYS' },
  });
}

const delay = () => new Promise((r) => setTimeout(r, 150));

function find(taskId: string): Row {
  const row = rows.find((r) => r.id === taskId);
  if (!row) throw new GraphQLRequestError(`Task with ID ${taskId} missing`, 'NOT_FOUND');
  return row;
}

function checkVersion(row: Row, expectedVersion: number) {
  if (!row.open || row.version !== expectedVersion) {
    throw new GraphQLRequestError(
      'This task was changed or completed by someone else. Refresh and try again.',
      'CONFLICT',
    );
  }
}

function checkTitle(title: string): string {
  const t = title.trim();
  if (!t) throw new GraphQLRequestError('A task needs a title', 'BAD_REQUEST');
  return t;
}

export const mockTasksApi: TasksApi = {
  async locations() {
    await delay();
    return locations;
  },
  async taskLists(locationId) {
    await delay();
    return lists.filter((l) => l.locationId === locationId).sort((a, b) => a.name.localeCompare(b.name));
  },
  async tasks(locationId, view, listId) {
    await delay();
    const today = todaySydney();
    return rows
      .filter((r) => r.open && r.locationId === locationId && (!listId || r.listId === listId))
      .map(present)
      .filter((t) => (view === 'DUE' ? t.showDate <= today : t.showDate > today))
      .sort((a, b) =>
        view === 'DUE' && a.overdue !== b.overdue ? (a.overdue ? -1 : 1) : a.showDate.localeCompare(b.showDate),
      );
  },
  async task(taskId) {
    await delay();
    const row = rows.find((r) => r.id === taskId);
    return row ? present(row) : null;
  },
  async createTask(locationId, input) {
    await delay();
    const today = todaySydney();
    const row: Row = {
      id: id(),
      locationId,
      title: checkTitle(input.title),
      description: input.description?.trim() || null,
      listId: input.listId,
      dueDate: input.dueDate ?? (input.recurrence ? today : null),
      recurrence: input.recurrence,
      open: true,
      version: 1,
      createdBy: ME,
      createdOn: today,
      lastCompletedAt: null,
      lastCompletedBy: null,
    };
    rows.push(row);
    return present(row);
  },
  async updateTask(taskId, expectedVersion, input) {
    await delay();
    const row = find(taskId);
    checkVersion(row, expectedVersion);
    Object.assign(row, {
      title: checkTitle(input.title),
      description: input.description?.trim() || null,
      listId: input.listId,
      dueDate: input.dueDate ?? (input.recurrence ? todaySydney() : null),
      recurrence: input.recurrence,
      version: row.version + 1,
    });
    return present(row);
  },
  async completeTask(taskId, expectedVersion) {
    await delay();
    const row = find(taskId);
    checkVersion(row, expectedVersion);
    if (row.recurrence) {
      const step = row.recurrence.every * (row.recurrence.unit === 'WEEKS' ? 7 : 1);
      row.dueDate = addDays(todaySydney(), step);
      row.lastCompletedAt = Math.floor(Date.now() / 1000);
      row.lastCompletedBy = ME;
    } else {
      row.open = false;
    }
    row.version += 1;
    return present(row);
  },
  async deleteTask(taskId) {
    await delay();
    rows.splice(rows.indexOf(find(taskId)), 1);
  },
  async createTaskList(locationId, name) {
    await delay();
    const list = { id: id(), name: name.trim(), locationId };
    lists.push(list);
    return list;
  },
  async renameTaskList(listId, name) {
    await delay();
    const list = lists.find((l) => l.id === listId);
    if (!list) throw new GraphQLRequestError(`Task list with ID ${listId} missing`, 'NOT_FOUND');
    list.name = name.trim();
    return list;
  },
  async deleteTaskList(listId) {
    await delay();
    const i = lists.findIndex((l) => l.id === listId);
    if (i >= 0) lists.splice(i, 1);
  },
};
