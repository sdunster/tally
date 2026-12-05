import { GraphQLRequestError } from '@/api/graphql';
import { MAX_LINKS } from '@/linkeddocuments/logic';
import type { LinkedDocument } from '@/linkeddocuments/types';

import { mockDocumentRow } from './documents';

// Documents linked from mock items, by the API's rules: live documents of the item's unit,
// each once, at most 10 links with the item's notes.

export function mockLinkedDocuments(ids: string[]): LinkedDocument[] {
  return ids.flatMap((id) => {
    const d = mockDocumentRow(id);
    return d ? [{ id: d.id, title: d.title, kind: d.kind }] : [];
  });
}

// Checks `documentIds` from a create or update; undefined leaves them as they are.
// `noteCount` is how many notes the item will link.
export function checkDocumentIds(
  ids: string[] | undefined,
  current: string[],
  locationId: string,
  noteCount: number,
): string[] | undefined {
  if (!ids) return undefined;
  if (ids.length + noteCount > MAX_LINKS) {
    throw new GraphQLRequestError(`At most ${MAX_LINKS} notes and documents can be linked`, 'BAD_REQUEST');
  }
  if (new Set(ids).size !== ids.length)
    throw new GraphQLRequestError('The same document is linked twice', 'BAD_REQUEST');
  const bad = ids.find((id) => !current.includes(id) && mockDocumentRow(id)?.locationId !== locationId);
  if (bad) throw new GraphQLRequestError(`Document with ID ${bad} missing`, 'BAD_REQUEST');
  return ids;
}
