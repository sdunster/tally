import type { DocumentKind } from '@/documents/types';

// A document linked from a task, map pin or other item: what the form needs to list it.
// The API's `documents` on those types (`documents { id title kind }`); one deleted since
// it was linked is left out there, though its ID stays in `documentIds`.
export type LinkedDocument = { id: string; title: string; kind: DocumentKind };
