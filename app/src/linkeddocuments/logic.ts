import { MAX_LINKED_NOTES } from '@/linkednotes/logic';

import type { LinkedDocument } from './types';

// The API's limit on links from one item, notes and documents together.
export const MAX_LINKS = MAX_LINKED_NOTES;

// One link in an edit form; `document` is null for one deleted since it was linked, whose
// ID is kept (and saved) but not shown.
export type DocumentLinkItem = { id: string; document: LinkedDocument | null };

export function fromLinked(ids: string[], documents: LinkedDocument[]): DocumentLinkItem[] {
  const byId = new Map(documents.map((d) => [d.id, d]));
  return ids.map((id) => ({ id, document: byId.get(id) ?? null }));
}

export function shownDocuments(items: DocumentLinkItem[]): LinkedDocument[] {
  return items.flatMap((i) => (i.document ? [i.document] : []));
}

// How many more links fit, given `others` (the item's linked notes). Hidden links count.
export function remainingSlots(items: DocumentLinkItem[], others = 0): number {
  return Math.max(0, MAX_LINKS - others - items.length);
}

// Documents not linked already, each once, up to `room`.
export function withAdded(items: DocumentLinkItem[], documents: LinkedDocument[], room: number): DocumentLinkItem[] {
  const have = new Set(items.map((i) => i.id));
  const added: DocumentLinkItem[] = [];
  for (const d of documents) {
    if (added.length >= room) break;
    if (have.has(d.id)) continue;
    have.add(d.id);
    added.push({ id: d.id, document: d });
  }
  return added.length ? [...items, ...added] : items;
}

// Brings titles up to date from the unit's documents; one missing from them is now deleted.
export function withLatest(items: DocumentLinkItem[], documents: LinkedDocument[]): DocumentLinkItem[] {
  const byId = new Map(documents.map((d) => [d.id, d]));
  let same = true;
  const next = items.map((i) => {
    const d = byId.get(i.id) ?? null;
    if (d?.title === i.document?.title && d?.kind === i.document?.kind) return i;
    same = false;
    return { id: i.id, document: d ? { id: d.id, title: d.title, kind: d.kind } : null };
  });
  return same ? items : next;
}

export function idsChanged(ids: string[], saved: string[]): boolean {
  return ids.length !== saved.length || ids.some((id, i) => id !== saved[i]);
}
