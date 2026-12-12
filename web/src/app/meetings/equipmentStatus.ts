/** Equipment statuses, as the app names them. */
export const STATUSES = [
  { value: "IN_SERVICE", label: "In service" },
  { value: "HAS_ISSUE", label: "Has an issue" },
  { value: "OUT_OF_SERVICE", label: "Out of service" },
  { value: "MISSING", label: "Missing" },
  { value: "BORROWED", label: "Borrowed" },
] as const;

export type Status = (typeof STATUSES)[number]["value"];

export function statusLabel(status: string): string {
  return STATUSES.find((s) => s.value === status)?.label ?? status;
}
