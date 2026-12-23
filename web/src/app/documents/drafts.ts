import type { Fields, Saved } from "./actions";

/** An edit left without saving it, and what it was made to (null for a new note). */
export interface Draft extends Fields {
  base: Saved | null;
}

/**
 * Unsaved edits, by document ("new" and the unit's ID for a new note), so that leaving
 * the editor for another page here loses nothing. They last until the page is closed or
 * reloaded, which the editor asks about first.
 */
export const drafts = new Map<string, Draft>();
