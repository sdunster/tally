import { GraphQLRequestError } from '@/api/graphql';
import { addDays, todaySydney } from '@/tasks/dates';
import type { Task, TaskInput, TaskList, TaskMember, TasksApi } from '@/tasks/types';

import { checkPhotoAssetIds, mockAttachedPhotos } from './attachments';
import { mockContact } from './contacts';
import { checkNoteIds, mockLinkedNotes } from './linkednotes';
import { mockNoteIdByTitle } from './notes';

// An in-memory stand-in for SESLogin's Tasks API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server (see SESLogin's api/README.md "Tasks"), so
// the screens can be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';
// The mock member, as the reservations mock has them.
const ME_MEMBER: TaskMember = { id: 'mock-me', firstName: 'Alex', lastName: 'Morgan' };

let nextId = 1;
const id = () => `mock-${nextId++}`;

const lists: TaskList[] = [
  { id: 'vehicles', name: 'Vehicles', locationId: 'kiama' },
  { id: 'shed', name: 'Shed', locationId: 'kiama' },
];

type Row = Omit<
  Task,
  'overdue' | 'overdueFrom' | 'list' | 'showDate' | 'assignees' | 'assignedToViewer' | 'photos' | 'notes'
> & {
  listId: string | null;
  createdOn: string;
};
const rows: Row[] = [];

function overdueFrom(r: Row): string | null {
  if (!r.dueDate) return null;
  return addDays(r.dueDate, r.recurrence?.unit === 'WEEKS' ? 7 : 1);
}

function member(personId: string): TaskMember | null {
  if (personId === ME_MEMBER.id) return ME_MEMBER;
  const c = mockContact(personId);
  return c ? { id: c.id, firstName: c.preferredName || c.firstName, lastName: c.lastName } : null;
}

function checkAssignees(ids: string[] | undefined, already: string[]): string[] | undefined {
  if (!ids) return undefined;
  const unique = [...new Set(ids)];
  if (unique.length > 20) throw new GraphQLRequestError('A task can be assigned to at most 20 members', 'BAD_REQUEST');
  const missing = unique.find((p) => !already.includes(p) && !member(p));
  if (missing) throw new GraphQLRequestError(`Person with ID ${missing} missing`, 'NOT_FOUND');
  return unique;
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
    assignees: r.assigneeIds
      .map(member)
      .filter((m): m is TaskMember => m !== null)
      .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName)),
    assignedToViewer: r.assigneeIds.includes(ME_MEMBER.id),
    photos: mockAttachedPhotos(r.photoAssetIds),
    notes: mockLinkedNotes(r.noteIds),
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
    assigneeIds: input.assigneeIds ?? [],
    photoAssetIds: input.photoAssetIds ?? [],
    noteIds: input.noteIds ?? [],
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
  seed('kiama', {
    title: 'Check radio batteries',
    description: 'All six handhelds in the comms cupboard. Swap any below 50%.',
    listId: null,
    dueDate: addDays(today, -2),
    recurrence: null,
    noteIds: [mockNoteIdByTitle('Radio channels')],
  });
  seed('kiama', {
    title: 'Wash and refuel KMA48',
    description: null,
    listId: 'vehicles',
    dueDate: addDays(today, -3),
    recurrence: { every: 1, unit: 'WEEKS' },
    assigneeIds: ['m3', 'm7'],
    noteIds: [mockNoteIdByTitle('KMA48 pre-start checklist'), mockNoteIdByTitle('Shed alarm code')],
  });
  seed('kiama', {
    title: 'Restock first aid kits',
    description: null,
    listId: 'shed',
    dueDate: null,
    recurrence: null,
  });
  seed('kiama', {
    title: 'Test generator',
    description: 'Run for 15 minutes under load.',
    listId: 'shed',
    dueDate: addDays(today, 5),
    recurrence: { every: 4, unit: 'WEEKS' },
  });
  seed('kiama', {
    title: 'Book vehicle service',
    description: null,
    listId: 'vehicles',
    dueDate: addDays(today, 12),
    recurrence: null,
    assigneeIds: ['m10'],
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
      assigneeIds: checkAssignees(input.assigneeIds, []) ?? [],
      photoAssetIds: checkPhotoAssetIds(input.photoAssetIds, []) ?? [],
      noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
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
      assigneeIds: checkAssignees(input.assigneeIds, row.assigneeIds) ?? row.assigneeIds,
      photoAssetIds: checkPhotoAssetIds(input.photoAssetIds, row.photoAssetIds) ?? row.photoAssetIds,
      noteIds: checkNoteIds(input.noteIds, row.noteIds, row.locationId) ?? row.noteIds,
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

// The ID of a seeded task, by title: for the mock items that link to tasks (see ./agendas).
export function mockTaskIdByTitle(title: string): string {
  const row = rows.find((r) => r.title === title);
  if (!row) throw new Error(`No mock task called ${title}`);
  return row.id;
}
