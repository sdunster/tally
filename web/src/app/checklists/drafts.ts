import type { Saved } from "./checklistActions";
import type { DraftItem } from "./items";

/** An edit left without saving it, and what it was made to (null for a new checklist). */
export interface Draft {
  readonly name: string;
  readonly description: string;
  readonly items: readonly DraftItem[];
  /** Typed into the field for a new item, but not added yet. */
  readonly adding: string;
  readonly base: Saved | null;
}

/**
 * Unsaved edits, by checklist ("new" and the unit's ID for a new one), so that leaving
 * the editor for another page here loses nothing, as in Documents.
 */
export const drafts = new Map<string, Draft>();
