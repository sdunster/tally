import { GraphQLRequestError } from '@/api/graphql';
import { PLACES } from '@/sopnotes/logic';
import type { SopNote, SopNotesApi, SopPlace } from '@/sopnotes/types';

import { mockNoteIdByTitle, mockNoteRow } from './notes';

// An in-memory stand-in for SESLogin's SOP notes API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// One note per place per unit, which must be a live note of that unit; places whose note
// has been deleted are left out of the list, as SESLogin does. State lasts until the app reloads.

// unit -> place -> note ID
const links = new Map<string, Map<SopPlace, string>>();

function unitLinks(locationId: string): Map<SopPlace, string> {
  let m = links.get(locationId);
  if (!m) {
    m = new Map();
    links.set(locationId, m);
  }
  return m;
}

// Something to show in Equipment and On Call from the start.
unitLinks('kiama').set('EQUIPMENT', mockNoteIdByTitle('KMA48 pre-start checklist'));
unitLinks('kiama').set('ON_CALL', mockNoteIdByTitle('Radio channels'));

const delay = () => new Promise((r) => setTimeout(r, 150));

// The unit's links in SESLogin's order, leaving out those whose note no longer exists.
export function mockSopNotes(locationId: string): SopNote[] {
  const m = unitLinks(locationId);
  return PLACES.flatMap(({ place }) => {
    const noteId = m.get(place);
    const note = noteId ? mockNoteRow(noteId) : undefined;
    return noteId && note && note.locationId === locationId
      ? [{ place, noteId, note: { id: note.id, title: note.title, content: note.content } }]
      : [];
  });
}

export const mockSopNotesApi: SopNotesApi = {
  async list(locationId) {
    await delay();
    return mockSopNotes(locationId);
  },
  async set(locationId, place, noteId) {
    await delay();
    if (!PLACES.some((p) => p.place === place)) {
      throw new GraphQLRequestError(`Unknown SOP place ${place}`, 'BAD_REQUEST');
    }
    const m = unitLinks(locationId);
    if (noteId === null) {
      m.delete(place);
    } else {
      if (mockNoteRow(noteId)?.locationId !== locationId) {
        throw new GraphQLRequestError('That note can’t be linked. It may have been deleted.', 'BAD_REQUEST');
      }
      m.set(place, noteId);
    }
    return mockSopNotes(locationId);
  },
};
