import type { GraphQLRequest } from '@/api/graphql';

import type { Note, NoteFolder, NoteInput, NoteLocation, NotesApi } from './types';

const NOTE = `
  id title content locationId version
  folder { id name }
  createdBy updatedBy createdAt updatedAt
`;

const FOLDER = 'id name locationId';

const NOTE_INPUT_ARGS = '$title: String!, $content: String, $folderId: ID';
const NOTE_INPUT_VALUES = 'title: $title, content: $content, folderId: $folderId';

// SESLogin's Notes API (`Location.notes`, `createNote`, …). See its api/README.md "Notes".
export function createNotesApi(request: GraphQLRequest): NotesApi {
  return {
    async locations() {
      const data = await request<{ tallyViewer: { locations: NoteLocation[] } }>(
        'query TallyLocations { tallyViewer { locations { id name } } }',
      );
      return [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name));
    },

    async noteFolders(locationId) {
      const data = await request<{ tallyLocation: { noteFolders: NoteFolder[] } }>(
        `query TallyNoteFolders($locationId: ID!) { tallyLocation(id: $locationId) { noteFolders { ${FOLDER} } } }`,
        { locationId },
      );
      return data.tallyLocation.noteFolders;
    },

    async notes(locationId, folderId) {
      const data = await request<{ tallyLocation: { notes: Note[] } }>(
        `query TallyNotes($locationId: ID!, $folderId: ID) {
          tallyLocation(id: $locationId) { notes(folderId: $folderId) { ${NOTE} } }
        }`,
        { locationId, folderId },
      );
      return data.tallyLocation.notes;
    },

    async note(id) {
      const data = await request<{ note: Note | null }>(`query TallyNote($id: ID!) { note(id: $id) { ${NOTE} } }`, {
        id,
      });
      return data.note;
    },

    async createNote(locationId, input: NoteInput) {
      const data = await request<{ createNote: Note }>(
        `mutation TallyCreateNote($locationId: ID!, ${NOTE_INPUT_ARGS}) {
          createNote(locationId: $locationId, ${NOTE_INPUT_VALUES}) { ${NOTE} }
        }`,
        { locationId, ...input },
      );
      return data.createNote;
    },

    async updateNote(id, expectedVersion, input: NoteInput) {
      const data = await request<{ updateNote: Note }>(
        `mutation TallyUpdateNote($id: ID!, $expectedVersion: Int!, ${NOTE_INPUT_ARGS}) {
          updateNote(id: $id, expectedVersion: $expectedVersion, ${NOTE_INPUT_VALUES}) { ${NOTE} }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateNote;
    },

    async deleteNote(id) {
      await request('mutation TallyDeleteNote($id: ID!) { deleteNote(id: $id) }', { id });
    },

    async createNoteFolder(locationId, name) {
      const data = await request<{ createNoteFolder: NoteFolder }>(
        `mutation TallyCreateNoteFolder($locationId: ID!, $name: String!) {
          createNoteFolder(locationId: $locationId, name: $name) { ${FOLDER} }
        }`,
        { locationId, name },
      );
      return data.createNoteFolder;
    },

    async renameNoteFolder(id, name) {
      const data = await request<{ renameNoteFolder: NoteFolder }>(
        `mutation TallyRenameNoteFolder($id: ID!, $name: String!) { renameNoteFolder(id: $id, name: $name) { ${FOLDER} } }`,
        { id, name },
      );
      return data.renameNoteFolder;
    },

    async deleteNoteFolder(id) {
      await request('mutation TallyDeleteNoteFolder($id: ID!) { deleteNoteFolder(id: $id) }', { id });
    },
  };
}
