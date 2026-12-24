/** What the task to get equipment fixed starts out as, as in the app. */
import { statusLabel } from "../meetings/equipmentStatus";
import { typeLabel, typePlural } from "./kinds";

/** The API's limit on a task's title. */
const MAX_TITLE = 200;

/** A change to a status that needs fixing. */
export interface Fault {
  readonly status: string;
  /** Why, which may be empty. */
  readonly comment: string;
  readonly by: string;
  /** Unix seconds. */
  readonly at: number;
}

const when = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Sydney",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function fixTask(
  item: { readonly name: string; readonly type: string },
  fault: Fault,
): { title: string; description: string } {
  const title =
    fault.status === "OUT_OF_SERVICE"
      ? `Get ${item.name} back in service`
      : `Fix issue with ${item.name}`;
  const what = `${item.name} (${typeLabel(item.type).toLowerCase()}) was marked “${statusLabel(fault.status)}”`;
  const lines = [
    `${what} on ${when.format(new Date(fault.at * 1000))} by ${fault.by}.`,
  ];
  if (fault.comment) lines.push("", `Reason: ${fault.comment}`);
  return {
    title:
      title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title,
    description: lines.join("\n"),
  };
}

/** The list it probably belongs on: one named for the type, or else a general one. */
export function suggestList<T extends { readonly name: string }>(
  lists: readonly T[],
  type: string,
): T | null {
  const names = [
    typePlural(type).toLowerCase(),
    typeLabel(type).toLowerCase(),
    "equipment",
    "maintenance",
    "repairs",
    "repair",
    "fixes",
  ];
  for (const name of names) {
    const found = lists.find((l) => l.name.trim().toLowerCase() === name);
    if (found) return found;
  }
  return null;
}
