import { GraphQLRequestError } from '@/api/graphql';
import type { Note, NoteFolder, NoteInput, NoteLocation, NotesApi } from '@/notes/types';

// An in-memory stand-in for SESLogin's Notes API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server (see SESLogin's api/README.md "Notes"), so
// the screens can be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

const locations: NoteLocation[] = [
  { id: 'hornsby', name: 'Hornsby Unit' },
  { id: 'ku-ring-gai', name: 'Ku-ring-gai Unit' },
];

let nextId = 1;
const id = () => `mock-note-${nextId++}`;

const folders: NoteFolder[] = [
  { id: 'vehicles', name: 'Vehicles', locationId: 'hornsby' },
  { id: 'comms', name: 'Comms', locationId: 'hornsby' },
];

type Row = Omit<Note, 'folder'> & { folderId: string | null };
const rows: Row[] = [];

const now = () => Math.floor(Date.now() / 1000);

function present(r: Row): Note {
  const folder = folders.find((f) => f.id === r.folderId);
  const { folderId: _folderId, ...rest } = r;
  return { ...rest, folder: folder ? { id: folder.id, name: folder.name } : null };
}

function seed(locationId: string, input: NoteInput, hoursAgo: number) {
  const at = now() - hoursAgo * 3600;
  rows.push({
    id: id(),
    locationId,
    title: input.title,
    content: input.content,
    folderId: input.folderId,
    version: 1,
    createdBy: 'sam.lee@example.com',
    updatedBy: 'sam.lee@example.com',
    createdAt: at,
    updatedAt: at,
  });
}

seed(
  'hornsby',
  {
    title: 'Radio channels',
    content: 'Ops: channel 1\nAdmin: channel 2\nFall-back: channel 5\n\nCall sign is Hornsby Base.',
    folderId: 'comms',
  },
  2,
);
seed(
  'hornsby',
  {
    title: 'HORN 15 pre-start checklist',
    content: 'Tyres, lights, fuel above half, first aid kit, chainsaw fuel.',
    folderId: 'vehicles',
  },
  30,
);
seed('hornsby', { title: 'Shed alarm code', content: 'Ask the unit commander.', folderId: null }, 200);
seed('ku-ring-gai', { title: 'Training night plan', content: '', folderId: null }, 5);

const delay = () => new Promise((r) => setTimeout(r, 150));

function find(noteId: string): Row {
  const row = rows.find((r) => r.id === noteId);
  if (!row) throw new GraphQLRequestError(`Note with ID ${noteId} missing`, 'NOT_FOUND');
  return row;
}

function checkTitle(title: string): string {
  const t = title.trim();
  if (!t) throw new GraphQLRequestError('A note needs a title', 'BAD_REQUEST');
  return t;
}

const content = (c: string) => (c.trim() ? c : '');

export const mockNotesApi: NotesApi = {
  async locations() {
    await delay();
    return locations;
  },
  async noteFolders(locationId) {
    await delay();
    return folders.filter((f) => f.locationId === locationId).sort((a, b) => a.name.localeCompare(b.name));
  },
  async notes(locationId, folderId) {
    await delay();
    return rows
      .filter((r) => r.locationId === locationId && (!folderId || r.folderId === folderId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(present);
  },
  async note(noteId) {
    await delay();
    const row = rows.find((r) => r.id === noteId);
    return row ? present(row) : null;
  },
  async createNote(locationId, input) {
    await delay();
    const at = now();
    const row: Row = {
      id: id(),
      locationId,
      title: checkTitle(input.title),
      content: content(input.content),
      folderId: input.folderId,
      version: 1,
      createdBy: ME,
      updatedBy: null,
      createdAt: at,
      updatedAt: at,
    };
    rows.push(row);
    return present(row);
  },
  async updateNote(noteId, expectedVersion, input) {
    await delay();
    const row = find(noteId);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This note was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    Object.assign(row, {
      title: checkTitle(input.title),
      content: content(input.content),
      folderId: input.folderId,
      version: row.version + 1,
      updatedBy: ME,
      updatedAt: now(),
    });
    return present(row);
  },
  async deleteNote(noteId) {
    await delay();
    rows.splice(rows.indexOf(find(noteId)), 1);
  },
  async createNoteFolder(locationId, name) {
    await delay();
    const folder = { id: id(), name: name.trim(), locationId };
    folders.push(folder);
    return folder;
  },
  async renameNoteFolder(folderId, name) {
    await delay();
    const folder = folders.find((f) => f.id === folderId);
    if (!folder) throw new GraphQLRequestError(`Note folder with ID ${folderId} missing`, 'NOT_FOUND');
    folder.name = name.trim();
    return folder;
  },
  async deleteNoteFolder(folderId) {
    await delay();
    const i = folders.findIndex((f) => f.id === folderId);
    if (i >= 0) folders.splice(i, 1);
  },
};
