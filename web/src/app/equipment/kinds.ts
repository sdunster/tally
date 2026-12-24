/** Equipment's types and statuses, in the app's words. */
import { statusLabel } from "../meetings/equipmentStatus";
import { dateToDay } from "../meetings/time";
import { dayInText } from "../tasks/dates";

export const TYPES = [
  { value: "VEHICLE", label: "Vehicle", plural: "Vehicles" },
  { value: "TRAILER", label: "Trailer", plural: "Trailers" },
  { value: "VESSEL", label: "Vessel", plural: "Vessels" },
  { value: "RADIO", label: "Radio", plural: "Radios" },
  { value: "DEVICE", label: "Device", plural: "Devices" },
  { value: "BAG", label: "Bag", plural: "Bags" },
  { value: "BOX", label: "Box", plural: "Boxes" },
  { value: "TOOL", label: "Tool", plural: "Tools" },
] as const;

export type Type = (typeof TYPES)[number]["value"];

/** A type's name. The API may add types this page doesn't know, which name themselves. */
export function typeLabel(type: string): string {
  const known = TYPES.find((t) => t.value === type);
  if (known) return known.label;
  const words = type.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function typePlural(type: string): string {
  return TYPES.find((t) => t.value === type)?.plural ?? typeLabel(type);
}

const HINTS: Record<string, string> = {
  IN_SERVICE: "Ready to use.",
  HAS_ISSUE: "Can still be used, but something needs fixing.",
  OUT_OF_SERVICE: "Can’t be used until it’s fixed.",
  MISSING: "Can’t be found.",
  BORROWED: "Out with someone else.",
};

export function statusHint(status: string): string {
  return HINTS[status] ?? "";
}

/** Whether a status means something needs fixing, so a task for it is offered. */
export function needsFixing(status: string): boolean {
  return status === "HAS_ISSUE" || status === "OUT_OF_SERVICE";
}

/** The day something happened, in a sentence: "today", "Sat 21 Nov". As the log's times are,
 * in this browser's time zone. */
export function dayOf(unixSeconds: number): string {
  return dayInText(
    dateToDay(new Date(unixSeconds * 1000)),
    dateToDay(new Date()),
  );
}

/** What an entry in the log says happened. */
export function logTitle(entry: {
  readonly kind: string;
  readonly previousStatus?: string | null;
  readonly status: string;
}): string {
  const status = statusLabel(entry.status);
  if (entry.kind === "CHECK") return `Checked · ${status}`;
  return entry.previousStatus
    ? `${statusLabel(entry.previousStatus)} → ${status}`
    : `Added · ${status}`;
}
