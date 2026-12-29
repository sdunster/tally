// Mirrors the API's Notes GraphQL types. Timestamps are Unix seconds.

export type NoteLocation = { id: string; name: string };

export type NoteFolder = { id: string; name: string; locationId: string };

export type Note = {
  id: string;
  title: string;
  // Markdown, limited to the subset in @tally/core/markdown; empty when there is none. The server
  // stores it as an opaque string.
  content: string;
  locationId: string;
  folder: { id: string; name: string } | null;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: number;
  updatedAt: number;
};

// The editable fields of a note. Every field is sent on save, so a null folder takes
// the note out of its folder.
export type NoteInput = {
  title: string;
  content: string;
  folderId: string | null;
};

export type NotesApi = {
  noteFolders(locationId: string): Promise<NoteFolder[]>;
  // Most recently changed first.
  notes(locationId: string, folderId: string | null): Promise<Note[]>;
  note(id: string): Promise<Note | null>;
  createNote(locationId: string, input: NoteInput): Promise<Note>;
  updateNote(id: string, expectedVersion: number, input: NoteInput): Promise<Note>;
  deleteNote(id: string): Promise<void>;
  createNoteFolder(locationId: string, name: string): Promise<NoteFolder>;
  renameNoteFolder(id: string, name: string): Promise<NoteFolder>;
  deleteNoteFolder(id: string): Promise<void>;
};
