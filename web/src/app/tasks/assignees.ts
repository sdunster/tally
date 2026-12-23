import { partyKey, type Party } from "../meetings/parties";

/** The API's limit. */
export const MAX_ASSIGNEES = 20;

/** "You", "You, Sam Lee", "Sam Lee +2"; null when it is the whole unit's. */
export function assigneeLabel(
  assignees: readonly Party[],
  assignedToViewer: boolean,
  myId: string | null,
): string | null {
  const others = assignees
    .filter((p) => !(p.kind === "MEMBER" && p.id === myId))
    .map((p) => p.name);
  const names = assignedToViewer ? ["You", ...others] : others;
  if (names.length === 0) return null;
  return names.length <= 2
    ? names.join(", ")
    : `${names[0]} +${names.length - 1}`;
}

/** Whether they are the same people, in any order. */
export function sameParties(a: readonly Party[], b: readonly Party[]): boolean {
  const keys = new Set(a.map(partyKey));
  return a.length === b.length && b.every((p) => keys.has(partyKey(p)));
}
