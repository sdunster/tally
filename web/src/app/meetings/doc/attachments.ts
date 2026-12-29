/** What a bullet can hold, and what a bullet made from some of them is called. */
import type { LinkField, LinkLists } from "@tally/core/meetings";
import { escapeMarkdown } from "@tally/core/markdown";

/** In the order the picker offers them. `command` is what is typed after a slash. */
export const KINDS = [
  {
    kind: "task",
    label: "Task",
    plural: "Tasks",
    command: "task",
    aliases: ["todo", "action"],
  },
  {
    kind: "event",
    label: "Calendar item",
    plural: "Calendar items",
    command: "calendar",
    aliases: ["event"],
  },
  {
    kind: "reservation",
    label: "Reservation",
    plural: "Reservations",
    command: "reservation",
    aliases: ["booking"],
  },
  {
    kind: "oncall",
    label: "On call",
    plural: "On calls",
    command: "oncall",
    aliases: ["on-call", "roster"],
  },
  {
    kind: "equipment",
    label: "Equipment",
    plural: "Equipment",
    command: "equipment",
    aliases: ["vehicle"],
  },
  {
    kind: "document",
    label: "Document",
    plural: "Documents",
    command: "document",
    aliases: ["note", "file", "pdf"],
  },
  {
    kind: "photo",
    label: "Photo",
    plural: "Photos",
    command: "photo",
    aliases: ["picture", "image"],
  },
] as const;

export type Kind = (typeof KINDS)[number]["kind"];

export const kindInfo = (kind: Kind) => KINDS.find((k) => k.kind === kind)!;

/** One attached thing. A note and a document are the same kind, in their own fields. */
export interface Attachment {
  readonly kind: Kind;
  readonly field: LinkField;
  readonly id: string;
  readonly name: string;
}

export const attachmentKey = (a: Pick<Attachment, "field" | "id">): string =>
  `${a.field}:${a.id}`;

/** The CSS `anchor-name` of its pill on a bullet, for what that opens to go beside. */
export const pillAnchor = (
  bulletId: string,
  { field, id }: Pick<Attachment, "field" | "id">,
): string => `--pill-${bulletId}-${field}-${id}`;

/**
 * A name for a bullet holding only these: the one thing's own name, or else what kinds
 * of thing they are ("On calls", "Calendar items and tasks").
 */
export function nameFor(attachments: readonly Attachment[]): string {
  if (attachments.length === 1) return attachments[0].name;
  const plurals = [...new Set(attachments.map((a) => a.kind))].map((kind, i) =>
    i === 0 ? kindInfo(kind).plural : kindInfo(kind).plural.toLowerCase(),
  );
  const last = plurals.pop() ?? "";
  return plurals.length > 0 ? `${plurals.join(", ")} and ${last}` : last;
}

/** {@link nameFor} as a bullet's text, which is Markdown. */
export const textFor = (attachments: readonly Attachment[]): string =>
  escapeMarkdown(nameFor(attachments));

/** Their IDs by the field each is linked in. */
export function linkIds(
  attachments: readonly Attachment[],
): Partial<LinkLists> {
  const ids: Partial<Record<LinkField, string[]>> = {};
  for (const { field, id } of attachments) {
    const list = (ids[field] ??= []);
    if (!list.includes(id)) list.push(id);
  }
  return ids;
}
