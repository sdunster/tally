import type { ImportedText } from './files';

// An imported text file waiting for the new-note editor, which takes it once on opening.
// Kept here rather than in route params, as a note can be 20,000 characters.
let pending: ImportedText | null = null;

export function setDraft(draft: ImportedText): void {
  pending = draft;
}

export function takeDraft(): ImportedText | null {
  const draft = pending;
  pending = null;
  return draft;
}
