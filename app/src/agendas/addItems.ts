import type { Photo } from '@/photos/types';

import { limitNoun, LINK_KINDS, MAX_LINKS, rowKey, type LinkKind, type LinkRow } from './links';
import { matchingOptions, type PickOption } from './pickers';
import type { LinkIds } from './types';

// The "Attach" sheet: every kind of item a topic can link, in one list.

// The sections of the sheet, in order.
export const SHEET_KINDS: { kind: LinkKind; title: string; noun: string }[] = [
  { kind: 'task', title: 'Tasks', noun: 'tasks' },
  { kind: 'event', title: 'Calendar', noun: 'calendar items coming up' },
  { kind: 'reservation', title: 'Reservations', noun: 'reservations coming up' },
  { kind: 'equipment', title: 'Equipment', noun: 'equipment' },
  { kind: 'role', title: 'On-call roles', noun: 'on-call roles' },
  { kind: 'photo', title: 'Photos', noun: 'photos' },
  { kind: 'note', title: 'Notes', noun: 'notes' },
  { kind: 'document', title: 'Documents (beta)', noun: 'documents' },
];

export const kindTitle = (kind: LinkKind): string => SHEET_KINDS.find((k) => k.kind === kind)!.title;

// The items already linked from any of a meeting's topics, as `rowKey`s, for the "On agenda"
// marks. Reads the topics' ID lists, so an item deleted since is in it too (harmlessly).
export function onAgendaKeys(items: LinkIds[]): Set<string> {
  const keys = new Set<string>();
  for (const item of items) {
    for (const { kind, field } of LINK_KINDS) {
      for (const id of item[field]) keys.add(rowKey(kind, id));
    }
  }
  return keys;
}

export const selectedCount = (selected: LinkRow[], kind: LinkKind): number =>
  selected.filter((r) => r.kind === kind).length;

export const isSelected = (selected: LinkRow[], kind: LinkKind, id: string): boolean =>
  selected.some((r) => r.kind === kind && r.id === id);

// Ticks a row, or unticks it. `remaining(kind)` is how many more of a kind the topic may take;
// a row of a kind that is full can't be ticked (a ticked one can always be unticked).
export function toggleRow(selected: LinkRow[], row: LinkRow, remaining: (kind: LinkKind) => number): LinkRow[] {
  if (isSelected(selected, row.kind, row.id)) return selected.filter((r) => !(r.kind === row.kind && r.id === row.id));
  if (selectedCount(selected, row.kind) >= remaining(row.kind)) return selected;
  return [...selected, row];
}

export const kindIsFull = (selected: LinkRow[], kind: LinkKind, remaining: (kind: LinkKind) => number): boolean =>
  selectedCount(selected, kind) >= remaining(kind);

// The line under a section's title once a limit matters: that no more can be chosen, or how
// many are. Null while nothing is chosen and room remains.
export function sectionHint(kind: LinkKind, chosen: number, remaining: number): string | null {
  const noun = limitNoun(kind);
  if (remaining <= 0) return `An item can hold at most ${MAX_LINKS} ${noun}.`;
  if (chosen >= remaining) return `${chosen} chosen. An item can hold at most ${MAX_LINKS} ${noun}.`;
  return chosen > 0 ? `${chosen} chosen` : null;
}

// One kind's part of the sheet as it loads.
export type SheetSection = {
  kind: LinkKind;
  status: 'loading' | 'error' | 'ready';
  error?: string;
  options: PickOption[];
  photos: Photo[];
  // More photos can be loaded.
  hasMore: boolean;
};

export type SheetRow =
  | { type: 'header'; key: string; kind: LinkKind; title: string; count: number | null }
  | { type: 'status'; key: string; text: string; loading: boolean; error: boolean }
  | { type: 'option'; key: string; kind: LinkKind; option: PickOption }
  | { type: 'photos'; key: string; photos: Photo[] }
  | { type: 'more'; key: string };

const status = (section: SheetSection, text: string, error = false, loading = false): SheetRow => ({
  type: 'status',
  key: `s:${section.kind}`,
  text,
  loading,
  error,
});

// The sheet's list from its sections. A search narrows every section by
// title or detail, leaves out a section with no match, and hides Photos (they have no text).
export function buildRows(sections: SheetSection[], query: string, columns: number): SheetRow[] {
  const searching = query.trim() !== '';
  const rows: SheetRow[] = [];
  for (const section of sections) {
    const { kind } = section;
    const title = kindTitle(kind);
    const noun = SHEET_KINDS.find((k) => k.kind === kind)!.noun;
    const header = (count: number | null): SheetRow => ({ type: 'header', key: `h:${kind}`, kind, title, count });
    if (section.status !== 'ready') {
      if (searching) continue;
      rows.push(header(null));
      rows.push(
        section.status === 'error'
          ? status(section, section.error ?? `Couldn’t load the unit’s ${noun}.`, true)
          : status(section, 'Loading…', false, true),
      );
      continue;
    }
    if (kind === 'photo') {
      if (searching) continue;
      rows.push(header(section.photos.length));
      if (section.photos.length === 0) rows.push(status(section, 'This unit has no photos in the last 30 days.'));
      for (let i = 0; i < section.photos.length; i += columns) {
        const chunk = section.photos.slice(i, i + columns);
        rows.push({ type: 'photos', key: `p:${chunk[0].id}`, photos: chunk });
      }
      if (section.hasMore) rows.push({ type: 'more', key: 'more:photo' });
      continue;
    }
    const shown = matchingOptions(section.options, query);
    if (searching && shown.length === 0) continue;
    rows.push(header(shown.length));
    if (shown.length === 0) rows.push(status(section, `This unit has no ${noun} yet.`));
    for (const option of shown) rows.push({ type: 'option', key: `o:${kind}:${option.id}`, kind, option });
  }
  return rows;
}
