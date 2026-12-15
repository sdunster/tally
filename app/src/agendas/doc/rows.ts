import type { Party } from '@/parties/types';

import type { LinkRow } from '../links';

// The rows of a meeting's document: its items, with the ones being added among them.

// An item being written that the API doesn't have yet.
export type Draft = {
  // `draft:…`, so it is never taken for an item's ID.
  key: string;
  // The item (or draft) it goes after; null for the end.
  after: string | null;
  text: string;
  // Whose it is, if that was chosen; null for nobody.
  owner?: Party | null;
  // What was put on it before it was added.
  rows: LinkRow[];
  // Being written, on its way to the API, or refused by it (and kept, to try again).
  status: 'writing' | 'adding' | 'failed';
  error: string | null;
  // Whether trying again by itself may help (no signal, say).
  retry: boolean;
};

const PREFIX = 'draft:';
export const draftKey = (n: number) => `${PREFIX}${n}`;
export const isDraftKey = (place: string) => place.startsWith(PREFIX);

export type DocRow<T> = { type: 'item'; key: string; item: T } | { type: 'draft'; key: string; draft: Draft };

// Items in order with each draft after the one it follows, or at the end. `resolve` gives the
// item a draft has become: that draft is left out, and one that followed it follows the item.
export function docRows<T extends { id: string }>(
  items: T[],
  drafts: Draft[],
  resolve: (key: string) => string | null,
): DocRow<T>[] {
  const rows: DocRow<T>[] = items.map((item) => ({ type: 'item', key: item.id, item }));
  const ids = new Set(items.map((i) => i.id));
  for (const draft of drafts) {
    const became = resolve(draft.key);
    if (became && ids.has(became)) continue;
    const after = draft.after === null ? null : (resolve(draft.after) ?? draft.after);
    const at = after === null ? -1 : rows.findIndex((r) => r.key === after);
    const row: DocRow<T> = { type: 'draft', key: draft.key, draft };
    if (at < 0) rows.push(row);
    else rows.splice(at + 1, 0, row);
  }
  return rows;
}

// `ids` with `id` put just after `after`, or first when that is null. One that isn't listed
// (deleted meanwhile) counts as the end.
export function placed(ids: string[], id: string, after: string | null): string[] {
  if (after === id) return ids;
  const next = ids.filter((i) => i !== id);
  const at = after === null ? 0 : next.indexOf(after) + 1;
  next.splice(after !== null && at === 0 ? next.length : at, 0, id);
  return next;
}

// Which gap between rows a row dragged to `y` (its middle) falls in: 0 is before the first.
export function gapAt(rows: { y: number; height: number }[], y: number): number {
  const at = rows.findIndex((r) => y < r.y + r.height / 2);
  return at < 0 ? rows.length : at;
}
