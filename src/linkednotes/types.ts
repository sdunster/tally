// A note linked from a task, map pin or other item: what the form needs to list it.
// SESLogin's `notes` on those types (`notes { id title }`); a note deleted since it was
// linked is left out there, though its ID stays in `noteIds`.
export type LinkedNote = { id: string; title: string };
