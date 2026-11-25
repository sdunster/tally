import type { ChecklistRun, ChecklistRunSummary } from './types';

const TZ = 'Australia/Sydney';

// How many finished runs a list shows at a time.
export const RUNS_PAGE = 20;

// "2:05 pm" today, otherwise e.g. "Mon 3 Nov, 2:05 pm" (with the year when it isn't this one).
export function formatRunTime(unixSeconds: number, now: Date = new Date()): string {
  const date = new Date(unixSeconds * 1000);
  const time = date.toLocaleTimeString('en-AU', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  const day = (d: Date) => d.toLocaleDateString('en-AU', { timeZone: TZ });
  if (day(date) === day(now)) return time;
  const year = (d: Date) => d.toLocaleDateString('en-AU', { timeZone: TZ, year: 'numeric' });
  // en-AU puts a comma after the weekday ("Mon, 3 Nov"), which reads badly before the time's.
  const on = date
    .toLocaleDateString('en-AU', {
      timeZone: TZ,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(year(date) === year(now) ? {} : { year: 'numeric' }),
    })
    .replace(',', '');
  return `${on}, ${time}`;
}

export function allChecked(run: ChecklistRunSummary): boolean {
  return run.checkedCount >= run.itemCount;
}

// "All 8 checked", "5 of 8 checked".
export function progressLabel(run: ChecklistRunSummary): string {
  return allChecked(run) ? `All ${run.itemCount} checked` : `${run.checkedCount} of ${run.itemCount} checked`;
}

// "Sam Lee · 2:05 pm", or just the time when the member is no longer known.
export function byLine(name: string | null, unixSeconds: number, now: Date = new Date()): string {
  const when = formatRunTime(unixSeconds, now);
  return name ? `${name} · ${when}` : when;
}

// What asking to finish a run with items left says, or null when every item is checked.
export function uncheckedWarning(run: ChecklistRunSummary): string | null {
  const left = run.itemCount - run.checkedCount;
  if (left <= 0) return null;
  return left === 1 ? '1 item isn’t checked.' : `${left} items aren’t checked.`;
}

// The run as it will look once the item at `index` is checked or cleared, shown while
// the change is being saved.
export function withItem(
  run: ChecklistRun,
  index: number,
  checked: boolean,
  by: string | null,
  now: number,
): ChecklistRun {
  const items = run.items.map((item) =>
    item.index === index && item.checked !== checked
      ? { ...item, checked, checkedAt: checked ? now : null, checkedBy: checked ? by : null }
      : item,
  );
  return { ...run, items, checkedCount: items.filter((i) => i.checked).length };
}
