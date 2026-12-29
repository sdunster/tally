import type { SopPlace } from '@/api/__generated__/operations';
import type { GraphQLRequest } from '@/api/graphql';

import type { SopNotesApi } from './types';

const SOP_NOTES = 'sopNotes { place noteId note { id title content } }';

// The SOP notes API (`TallyLocation.sopNotes`, `setSopNote`). It is its own query,
// like Profile's `isDev`, so an API without it fails only this request.
export function createSopNotesApi(request: GraphQLRequest): SopNotesApi {
  return {
    async list(locationId) {
      const data = await request(
        `query TallySopNotes($locationId: ID!) { tallyLocation(id: $locationId) { ${SOP_NOTES} } }`,
        { locationId },
      );
      return data.tallyLocation.sopNotes;
    },

    async set(locationId, place, noteId) {
      const data = await request(
        `mutation TallySetSopNote($locationId: ID!, $place: SopPlace!, $noteId: ID) {
          setSopNote(locationId: $locationId, place: $place, noteId: $noteId) { ${SOP_NOTES} }
        }`,
        // The app's own type also allows places it doesn't know, which it never offers to set.
        { locationId, place: place as SopPlace, noteId },
      );
      return data.setSopNote.sopNotes;
    },
  };
}
