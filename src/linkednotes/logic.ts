import type { LinkedNote } from './types';

// SESLogin's limit on notes linked from a task, map pin, piece of equipment, calendar
// event or on-call role.
export const MAX_LINKED_NOTES = 10;

// One link in an edit form. `title` is null for a note that has been deleted since it was
// linked: SESLogin lets it stay linked, so its ID is kept (and saved) but it isn't shown.
export type LinkItem = { id: string; title: string | null };

// The links an item has: every ID it stores, in order, titled from the notes it lists.
export function fromLinked(noteIds: string[], notes: LinkedNote[]): LinkItem[] {
  const titles = new Map(notes.map((n) => [n.id, n.title]));
  return noteIds.map((id) => ({ id, title: titles.get(id) ?? null }));
}

// The links to show: those whose note still exists.
export function shownLinks(items: LinkItem[]): LinkedNote[] {
  return items.flatMap((i) => (i.title === null ? [] : [{ id: i.id, title: i.title }]));
}

// How many more notes may be linked. Hidden (deleted) links count: SESLogin counts them.
export function remainingSlots(items: LinkItem[]): number {
  return Math.max(0, MAX_LINKED_NOTES - items.length);
}

// The IDs to save, in order, deleted notes' included.
export function noteIdsOf(items: LinkItem[]): string[] {
  return items.map((i) => i.id);
}

// Notes to add: those not linked already, each once, up to the limit.
export function addableNotes(items: LinkItem[], notes: LinkedNote[]): LinkedNote[] {
  const have = new Set(noteIdsOf(items));
  const seen = new Set<string>();
  return notes
    .filter((n) => {
      if (have.has(n.id) || seen.has(n.id)) return false;
      seen.add(n.id);
      return true;
    })
    .slice(0, remainingSlots(items));
}

export function withAdded(items: LinkItem[], notes: LinkedNote[]): LinkItem[] {
  const added = addableNotes(items, notes);
  return added.length === 0 ? items : [...items, ...added.map((n) => ({ id: n.id, title: n.title }))];
}

export function withoutLink(items: LinkItem[], id: string): LinkItem[] {
  return items.filter((i) => i.id !== id);
}

// Brings the titles up to date from the unit's notes, e.g. after one was edited or deleted.
// Links keep their place; one missing from `notes` is now deleted, so it is hidden.
export function withTitles(items: LinkItem[], notes: LinkedNote[]): LinkItem[] {
  const titles = new Map(notes.map((n) => [n.id, n.title]));
  let same = true;
  const next = items.map((i) => {
    const title = titles.get(i.id) ?? null;
    if (title === i.title) return i;
    same = false;
    return { id: i.id, title };
  });
  return same ? items : next;
}

// Whether the IDs to save differ from what the item has: the same IDs in the same order
// means leaving `noteIds` out, so links nobody touched stay as they are.
export function linksChanged(items: LinkItem[], saved: string[]): boolean {
  const ids = noteIdsOf(items);
  return ids.length !== saved.length || ids.some((id, i) => id !== saved[i]);
}

// Notes matching what was typed in the picker's search box, by title, ignoring case.
export function matchingNotes<T extends { title: string }>(notes: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  return q ? notes.filter((n) => n.title.toLowerCase().includes(q)) : notes;
}
