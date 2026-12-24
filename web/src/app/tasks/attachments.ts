import type { Readable } from "../meetings/DocumentViewer";

/** The API's limit on photos, and on notes and documents together. */
export const MAX_ATTACHED = 10;

/** A photo on the form: attached, or uploading (no `id` yet), or one that couldn't. */
export interface PhotoItem {
  readonly key: string;
  readonly id: string | null;
  readonly thumbUrl: string | null | undefined;
  readonly fullUrl: string | null | undefined;
  /** What was chosen from this computer, to try again. */
  readonly file?: File;
  readonly error?: string;
}

/** A linked note or document; `title` is null for one deleted since, which stays linked. */
export interface LinkItem {
  readonly id: string;
  readonly field: "noteIds" | "documentIds";
  readonly kind: Readable["kind"];
  readonly title: string | null;
}

/** Every link a task or map pin stores, in order, titled from the notes and documents it lists. */
export function linkItems(task: {
  readonly noteIds: readonly string[];
  readonly notes: readonly { readonly id: string; readonly title: string }[];
  readonly documentIds: readonly string[];
  readonly documents: readonly {
    readonly id: string;
    readonly title: string;
    readonly kind: string;
  }[];
}): LinkItem[] {
  const notes = new Map(task.notes.map((n) => [n.id, n]));
  const documents = new Map(task.documents.map((d) => [d.id, d]));
  return [
    ...task.noteIds.map((id) => ({
      id,
      field: "noteIds" as const,
      kind: "NOTE" as const,
      title: notes.get(id)?.title ?? null,
    })),
    ...task.documentIds.map((id) => ({
      id,
      field: "documentIds" as const,
      kind: documentKind(documents.get(id)?.kind),
      title: documents.get(id)?.title ?? null,
    })),
  ];
}

export function documentKind(kind: string | undefined): "PDF" | "DOCUMENT" {
  return kind === "PDF" ? "PDF" : "DOCUMENT";
}

/** The IDs to save, or undefined when they are as they were, which leaves them alone. */
export function changedIds(
  ids: readonly string[],
  saved: readonly string[],
): readonly string[] | undefined {
  return ids.length === saved.length && ids.every((id, i) => id === saved[i])
    ? undefined
    : ids;
}
