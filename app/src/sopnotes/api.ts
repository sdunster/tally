import type { GraphQLRequest } from '@/api/graphql';

import type { SopNote, SopNotesApi } from './types';

const SOP_NOTES = 'sopNotes { place noteId note { id title content } }';

// SESLogin's SOP notes API (`TallyLocation.sopNotes`, `setSopNote`). It is its own query,
// like Profile's `isDev`, so a SESLogin without it fails only this request.
export function createSopNotesApi(request: GraphQLRequest): SopNotesApi {
  return {
    async list(locationId) {
      const data = await request<{ tallyLocation: { sopNotes: SopNote[] } }>(
        `query TallySopNotes($locationId: ID!) { tallyLocation(id: $locationId) { ${SOP_NOTES} } }`,
        { locationId },
      );
      return data.tallyLocation.sopNotes;
    },

    async set(locationId, place, noteId) {
      const data = await request<{ setSopNote: { sopNotes: SopNote[] } }>(
        `mutation TallySetSopNote($locationId: ID!, $place: SopPlace!, $noteId: ID) {
          setSopNote(locationId: $locationId, place: $place, noteId: $noteId) { ${SOP_NOTES} }
        }`,
        { locationId, place, noteId },
      );
      return data.setSopNote.sopNotes;
    },
  };
}
