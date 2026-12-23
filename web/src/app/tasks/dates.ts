/**
 * When tasks are due. A task's dates are days in Sydney (`YYYY-MM-DD`), wherever this
 * browser is, as in the API (see api/src/tasks.rs).
 */
import { addDays, dayTitle, dayToDate } from "../meetings/time";

export type TaskView = "DUE" | "SCHEDULED";

export interface Recurrence {
  readonly every: number;
  readonly unit: string;
}

const sydneyDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Australia/Sydney",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todaySydney(now: Date = new Date()): string {
  return sydneyDay.format(now);
}

/** "Today", "Yesterday" or "Sat 21 Nov", from Sydney's today. */
export function formatDay(day: string, today: string = todaySydney()): string {
  return day === addDays(today, -1)
    ? "Yesterday"
    : dayTitle(day, dayToDate(today));
}

/** {@link formatDay} for the middle of a sentence. */
export function dayInText(day: string, today?: string): string {
  return formatDay(day, today).replace(/^(To|Yes)/, (s) => s.toLowerCase());
}

export function formatRecurrence({ every, unit }: Recurrence): string {
  const one = unit === "WEEKS" ? "week" : "day";
  return every === 1 ? `Every ${one}` : `Every ${every} ${one}s`;
}

export interface TaskDates {
  readonly dueDate?: string | null;
  readonly showDate: string;
  readonly overdue: boolean;
  readonly overdueFrom?: string | null;
}

/** "Overdue, due Mon 3 Nov", "Due today", "Starts Fri 7 Nov"; null for one with no date. */
export function whenLabel(
  task: TaskDates,
  view: TaskView,
  today: string = todaySydney(),
): string | null {
  if (view === "SCHEDULED") return `Starts ${dayInText(task.showDate, today)}`;
  if (!task.dueDate) return null;
  if (task.overdue) return `Overdue, due ${dayInText(task.dueDate, today)}`;
  // A weekly task has a full week before it turns overdue.
  const lastDay = task.overdueFrom
    ? addDays(task.overdueFrom, -1)
    : task.dueDate;
  return `${lastDay === task.dueDate ? "Due" : "Due by"} ${dayInText(lastDay, today)}`;
}
