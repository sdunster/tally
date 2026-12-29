import { toPlainText } from '@tally/core/markdown';

import type { MiniApp } from '@/apps/registry';
import { findApp } from '@/apps/registry';

import type { SopNote, SopPlace } from './types';

// A place a unit can link an SOP note to. `appId` is the app in the registry it shows in.
export type PlaceInfo = { place: SopPlace; label: string; appId: string };

// Every place this build knows, in the API's order. Labels use the apps' names.
export const PLACES: PlaceInfo[] = [
  { place: 'ON_CALL', label: 'On Call', appId: 'oncall' },
  { place: 'EQUIPMENT', label: 'Equipment', appId: 'equipment' },
  { place: 'EQUIPMENT_BORROWING', label: 'Borrowing equipment', appId: 'equipment' },
  { place: 'TASKS', label: 'Tasks', appId: 'tasks' },
  { place: 'CALENDAR', label: 'Calendar', appId: 'calendar' },
  { place: 'MAP', label: 'Map', appId: 'map' },
  { place: 'RESERVATIONS', label: 'Reservations', appId: 'reservations' },
  { place: 'NOTES', label: 'Notes', appId: 'notes' },
  { place: 'PHOTOS', label: 'Photos', appId: 'photos' },
];

export function placeInfo(place: SopPlace): PlaceInfo | undefined {
  return PLACES.find((p) => p.place === place);
}

export function placeLabel(place: SopPlace): string {
  return placeInfo(place)?.label ?? place;
}

// The place's app, for its icon and colour.
export function placeApp(place: SopPlace): MiniApp | undefined {
  const info = placeInfo(place);
  return info ? findApp(info.appId) : undefined;
}

// The unit's link for a place, or null when it has none. Places this build doesn't know are
// never asked for, so they're ignored.
export function findSop(notes: SopNote[], place: SopPlace): SopNote | null {
  return notes.find((n) => n.place === place) ?? null;
}

// Past this, a line is likely cut short in a two-line preview.
const PREVIEW_CHARS = 100;

// A note's first non-empty line as plain text, without its Markdown markers (heading hashes,
// bullets, emphasis, link syntax), empty when the note has no text; and whether the note has
// more to read than a two-line preview of that line shows.
export function preview(content: string): { line: string; more: boolean } {
  const lines = toPlainText(content)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const line = lines[0] ?? '';
  return { line, more: lines.length > 1 || line.length > PREVIEW_CHARS };
}

// The title a "New Note" for a place starts with, e.g. "Kiama Unit Equipment SOP".
export function newNoteTitle(place: SopPlace, unitName?: string): string {
  return `${unitName ? `${unitName} ` : ''}${placeLabel(place)} SOP`;
}
