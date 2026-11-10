// Tasks dates are Sydney-local calendar days as `YYYY-MM-DD`, the same as SESLogin.

const SYDNEY = 'Australia/Sydney';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

// Today in Sydney, whatever timezone the device is in.
export function todaySydney(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SYDNEY,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

// A day as a local Date at midnight, for date pickers.
export function dayToDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function dateToDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(day: string, days: number): string {
  const date = dayToDate(day);
  date.setDate(date.getDate() + days);
  return dateToDay(date);
}

// "Today", "Tomorrow", "Yesterday", or e.g. "Mon 3 Nov" (with the year when it isn't this one).
export function formatDay(day: string, today: string = todaySydney()): string {
  if (day === today) return 'Today';
  if (day === addDays(today, 1)) return 'Tomorrow';
  if (day === addDays(today, -1)) return 'Yesterday';
  const date = dayToDate(day);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return date.toLocaleDateString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function formatRecurrence(r: { every: number; unit: 'DAYS' | 'WEEKS' }): string {
  const unit = r.unit === 'DAYS' ? 'day' : 'week';
  return r.every === 1 ? `Every ${unit}` : `Every ${r.every} ${unit}s`;
}
