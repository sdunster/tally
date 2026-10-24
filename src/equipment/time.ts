const TZ = 'Australia/Sydney';

// "2:05 pm" today, otherwise e.g. "3 Nov" (with the year when it isn't this one).
export function formatWhen(unixSeconds: number, now: Date = new Date()): string {
  const date = new Date(unixSeconds * 1000);
  const day = (d: Date) => d.toLocaleDateString('en-AU', { timeZone: TZ });
  if (day(date) === day(now)) {
    return date.toLocaleTimeString('en-AU', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  }
  const year = (d: Date) => d.toLocaleDateString('en-AU', { timeZone: TZ, year: 'numeric' });
  return date.toLocaleDateString('en-AU', {
    timeZone: TZ,
    day: 'numeric',
    month: 'short',
    ...(year(date) === year(now) ? {} : { year: 'numeric' }),
  });
}

// A log entry's full date and time, e.g. "Mon 3 Nov 2025, 2:05 pm".
export function formatLogTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString('en-AU', {
    timeZone: TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
