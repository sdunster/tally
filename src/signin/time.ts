// Sign-in times are Unix seconds. They are shown in the device's own time zone.

export const FORGOT_AFTER_SECONDS = 12 * 60 * 60;

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function secondsToDate(seconds: number): Date {
  return new Date(seconds * 1000);
}

export function dateToSeconds(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

// 3725 -> "01:02:05".
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

// 12300 -> "3 h 25 min".
export function formatDuration(totalSeconds: number): string {
  const minutes = Math.max(0, Math.round(totalSeconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// "3:15 pm", plus the day ("Mon 3 Nov, 3:15 pm") when it isn't today.
export function formatSince(seconds: number, now: Date = new Date()): string {
  const date = secondsToDate(seconds);
  const time = date.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return time;
  const day = date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${time}`;
}

// "Mon 3 Nov, 3:15 pm" for the date and time fields.
export function formatDateTime(date: Date): string {
  return `${date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}, ${date.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`;
}

export type TimeProblem = 'order' | 'future' | null;

// The kiosk's rules: the end is after the start, and not in the future.
export function timeProblem(startTime: number, endTime: number, now: number = nowSeconds()): TimeProblem {
  if (endTime <= startTime) return 'order';
  if (endTime > now) return 'future';
  return null;
}

export const timeProblemText: Record<Exclude<TimeProblem, null>, string> = {
  order: 'The end must be after the start.',
  future: 'The end can’t be in the future.',
};

export function isOverTwelveHours(startTime: number, endTime: number): boolean {
  return endTime - startTime > FORGOT_AFTER_SECONDS;
}
