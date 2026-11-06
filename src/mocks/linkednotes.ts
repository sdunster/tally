import { GraphQLRequestError } from '@/api/graphql';
import { MAX_LINKED_NOTES } from '@/linkednotes/logic';
import type { LinkedNote } from '@/linkednotes/types';

import { mockNoteRow } from './notes';

// Notes linked from the mock tasks and pins, by the same rules as SESLogin (see its
// api/README.md "Linked notes"): up to 10 live notes of the item's unit, each once.

// The linked notes, in order; a note deleted since is left out.
export function mockLinkedNotes(ids: string[]): LinkedNote[] {
  return ids.flatMap((id) => {
    const note = mockNoteRow(id);
    return note ? [{ id: note.id, title: note.title }] : [];
  });
}

// Checks `noteIds` from a create or update; undefined leaves them as they are. A note already
// linked may stay whatever has become of it.
export function checkNoteIds(ids: string[] | undefined, current: string[], locationId: string): string[] | undefined {
  if (!ids) return undefined;
  if (ids.length > MAX_LINKED_NOTES) {
    throw new GraphQLRequestError(`At most ${MAX_LINKED_NOTES} notes can be linked`, 'BAD_REQUEST');
  }
  if (new Set(ids).size !== ids.length) throw new GraphQLRequestError('The same note is linked twice', 'BAD_REQUEST');
  const bad = ids.find((id) => !current.includes(id) && mockNoteRow(id)?.locationId !== locationId);
  if (bad) throw new GraphQLRequestError(`Note with ID ${bad} missing`, 'BAD_REQUEST');
  return ids;
}
