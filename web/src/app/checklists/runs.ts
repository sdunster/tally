import { whenText } from "../meetings/time";

export interface Progress {
  readonly itemCount: number;
  readonly checkedCount: number;
}

export function allChecked(run: Progress): boolean {
  return run.checkedCount >= run.itemCount;
}

/** "All 8 checked", "5 of 8 checked". */
export function progressLabel(run: Progress): string {
  return allChecked(run)
    ? `All ${run.itemCount} checked`
    : `${run.checkedCount} of ${run.itemCount} checked`;
}

/** "Sam Lee · Today, 2:05 pm", or just the time when the member is no longer known. */
export function byLine(
  name: string | null | undefined,
  unixSeconds: number,
  now: Date = new Date(),
): string {
  const when = whenText(unixSeconds, now);
  return name ? `${name} · ${when}` : when;
}

/** "Started by Sam Lee · Today, 2:05 pm", or "Started · Today, 2:05 pm". */
export function doneBy(
  what: "Started" | "Finished",
  name: string | null | undefined,
  unixSeconds: number,
  now?: Date,
): string {
  return `${what}${name ? ` by ${name}` : ""} · ${whenText(unixSeconds, now)}`;
}

/** What asking to finish a run with items left says, or null when all are checked. */
export function uncheckedWarning(run: Progress): string | null {
  const left = run.itemCount - run.checkedCount;
  if (left <= 0) return null;
  return left === 1 ? "1 item isn't checked." : `${left} items aren't checked.`;
}
