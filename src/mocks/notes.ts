import { GraphQLRequestError } from '@/api/graphql';
import type { Note, NoteFolder, NoteInput, NotesApi } from '@/notes/types';

// An in-memory stand-in for SESLogin's Notes API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server (see SESLogin's api/README.md "Notes"), so
// the screens can be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

let nextId = 1;
const id = () => `mock-note-${nextId++}`;

const folders: NoteFolder[] = [
  { id: 'vehicles', name: 'Vehicles', locationId: 'kiama' },
  { id: 'comms', name: 'Comms', locationId: 'kiama' },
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

// Every element of the Markdown subset, with invented details.
const FORMATTING_SAMPLE = [
  '# Training night guide',
  '## Before you arrive',
  'Bring your **PPE**, a *water bottle* and ~~last month’s roster~~.',
  'A single newline is a line break.',
  '',
  'Use `radio check` on channel 3. Escaped marks stay put: \\*not italic\\*, snake_case_name and #1 stay as typed.',
  '',
  '- Boots and helmet',
  '* Gloves',
  '  - Spare pair in the shed',
  '    - Deeper items stay at the same nested level',
  '- [ ] A bullet whose text starts with brackets',
  '',
  '1. Sign in at the kiosk',
  '2. Collect a radio',
  '7. Numbers show as typed',
  '',
  '> Safety first.',
  '> Then the paperwork, with a **bold** reminder.',
  'This line is not part of the quote.',
  '',
  '### Three hashes stay literal',
  '',
  '```',
  'Channel 1: Ops',
  'Channel 2: **Admin** (no formatting in here)',
  '```',
  '',
  'Rosters: https://example.com/roster, or [the unit page](https://example.com/unit).',
  'Email training@example.com, call 0491 570 156, (02) 5550 0123 or 13 11 14.',
  '[Not a link](javascript:alert) and an **unclosed bold stay literal.',
  '',
  '![Gate keypad](attachment:sample-photo-1)',
  '![Site map](https://example.com/map.png)',
].join('\n');

seed('kiama', { title: 'Formatting sample', content: FORMATTING_SAMPLE, folderId: null }, 1);
seed(
  'kiama',
  {
    title: 'Radio channels',
    content: 'Ops: channel 1\nAdmin: channel 2\nFall-back: channel 5\n\nCall sign is Kiama Base.',
    folderId: 'comms',
  },
  2,
);
seed(
  'kiama',
  {
    title: 'KMA48 pre-start checklist',
    content: 'Tyres, lights, fuel above half, first aid kit, chainsaw fuel.',
    folderId: 'vehicles',
  },
  30,
);
seed('kiama', { title: 'Shed alarm code', content: 'Ask the unit commander.', folderId: null }, 200);
seed('ku-ring-gai', { title: 'Training night plan', content: '', folderId: null }, 5);

// A live mock note, for the items that link to notes (see ./linkednotes).
export function mockNoteRow(
  noteId: string,
): { id: string; title: string; content: string; locationId: string } | undefined {
  return rows.find((r) => r.id === noteId);
}

// The ID of a seeded note, by title. Used to seed links on the mock tasks and pins.
export function mockNoteIdByTitle(title: string): string {
  const row = rows.find((r) => r.title === title);
  if (!row) throw new Error(`No mock note called ${title}`);
  return row.id;
}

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
