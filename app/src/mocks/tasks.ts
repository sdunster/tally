import { GraphQLRequestError } from '@/api/graphql';
import { addDays, todaySydney } from '@/tasks/dates';
import type { Party } from '@/parties/types';
import type { Task, TaskInput, TaskList, TasksApi } from '@/tasks/types';

import { checkPhotoAssetIds, mockAttachedPhotos } from './attachments';
import { checkDocumentIds, mockLinkedDocuments } from './linkeddocuments';
import { checkNoteIds, mockLinkedNotes } from './linkednotes';
import { mockNoteIdByTitle } from './notes';
import { MOCK_ME, mockCheckParties, mockMember, mockShowParties } from './parties';

// An in-memory stand-in for the Tasks API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server, so
// the screens can be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

let nextId = 1;
const id = () => `mock-${nextId++}`;

const lists: TaskList[] = [
  { id: 'vehicles', name: 'Vehicles', locationId: 'kiama' },
  { id: 'shed', name: 'Shed', locationId: 'kiama' },
];

type Row = Omit<
  Task,
  | 'overdue'
  | 'overdueFrom'
  | 'list'
  | 'showDate'
  | 'assigneeIds'
  | 'assignees'
  | 'assignedToViewer'
  | 'photos'
  | 'notes'
  | 'documents'
> & {
  // Everyone it's assigned to, as saved.
  assigned: Party[];
  listId: string | null;
  createdOn: string;
};
const rows: Row[] = [];

function overdueFrom(r: Row): string | null {
  if (!r.dueDate) return null;
  return addDays(r.dueDate, r.recurrence?.unit === 'WEEKS' ? 7 : 1);
}

function checkAssignees(list: Party[] | undefined, already: Party[]): Party[] | undefined {
  return list && mockCheckParties(list, already, 20, 'A task can be assigned to at most 20 people');
}

function present(r: Row): Task {
  const today = todaySydney();
  const from = overdueFrom(r);
  const list = lists.find((l) => l.id === r.listId);
  const { listId: _listId, createdOn, assigned, ...rest } = r;
  return {
    ...rest,
    showDate: r.dueDate ?? createdOn,
    overdueFrom: from,
    overdue: r.open && from !== null && today >= from,
    list: list ? { id: list.id, name: list.name } : null,
    assigneeIds: assigned.filter((p) => p.kind === 'MEMBER').map((p) => p.id!),
    assignees: mockShowParties(assigned),
    assignedToViewer: assigned.some((p) => p.kind === 'MEMBER' && p.id === MOCK_ME.id),
    photos: mockAttachedPhotos(r.photoAssetIds),
    notes: mockLinkedNotes(r.noteIds),
    documents: mockLinkedDocuments(r.documentIds),
  };
}

// A seeded task; `assigneeIds` are members, looked up as the mock contacts have them.
function seed(locationId: string, { assigneeIds, ...input }: TaskInput & { assigneeIds?: string[] }) {
  const today = todaySydney();
  rows.push({
    id: id(),
    locationId,
    title: input.title,
    description: input.description,
    listId: input.listId,
    dueDate: input.dueDate ?? (input.recurrence ? today : null),
    recurrence: input.recurrence,
    assigned: (assigneeIds ?? []).map(mockMember).filter((p): p is Party => p !== null),
    photoAssetIds: input.photoAssetIds ?? [],
    noteIds: input.noteIds ?? [],
    documentIds: input.documentIds ?? [],
    open: true,
    version: 1,
    createdBy: 'sam.lee@example.com',
    createdOn: today,
    lastCompletedAt: null,
    lastCompletedBy: null,
    completedAt: null,
    completedBy: null,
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
  // A completed one, which only Search finds.
  seed('kiama', {
    title: 'Replace the flood boat bung',
    description: 'The old one was cracked.',
    listId: 'vehicles',
    dueDate: addDays(today, -10),
    recurrence: null,
  });
  Object.assign(rows[rows.length - 1], {
    open: false,
    completedAt: Math.floor(Date.now() / 1000) - 8 * 24 * 60 * 60,
    completedBy: 'Sam Lee',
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
      assigned: checkAssignees(input.assignees, []) ?? [],
      photoAssetIds: checkPhotoAssetIds(input.photoAssetIds, []) ?? [],
      noteIds: checkNoteIds(input.noteIds, [], locationId) ?? [],
      documentIds: checkDocumentIds(input.documentIds, [], locationId, input.noteIds?.length ?? 0) ?? [],
      open: true,
      version: 1,
      createdBy: ME,
      createdOn: today,
      lastCompletedAt: null,
      lastCompletedBy: null,
      completedAt: null,
      completedBy: null,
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
      assigned: checkAssignees(input.assignees, row.assigned) ?? row.assigned,
      photoAssetIds: checkPhotoAssetIds(input.photoAssetIds, row.photoAssetIds) ?? row.photoAssetIds,
      noteIds: checkNoteIds(input.noteIds, row.noteIds, row.locationId) ?? row.noteIds,
      documentIds:
        checkDocumentIds(input.documentIds, row.documentIds, row.locationId, (input.noteIds ?? row.noteIds).length) ??
        row.documentIds,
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
      row.completedAt = Math.floor(Date.now() / 1000);
      row.completedBy = 'Alex Morgan';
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
// Every task, open and completed, for the mock search.
export function mockAllTasks(): Task[] {
  return rows.map(present);
}

export function mockTaskIdByTitle(title: string): string {
  const row = rows.find((r) => r.title === title);
  if (!row) throw new Error(`No mock task called ${title}`);
  return row.id;
}
