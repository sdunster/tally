import type { Photo } from './types';

const DAY = 24 * 60 * 60;
const HOUR = 60 * 60;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

// The phone's own calendar date, as YYYY-MM-DD. Days are the viewer's, not Sydney's.
export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// "Today", "Yesterday", then "Monday 2 November" (with the year when it isn't this one).
export function dayHeading(date: Date, now: Date = new Date()): string {
  const key = dayKey(date);
  if (key === dayKey(now)) return 'Today';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (key === dayKey(yesterday)) return 'Yesterday';
  const base = `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? base : `${base} ${date.getFullYear()}`;
}

export type PhotoDay = { key: string; title: string; photos: Photo[] };

// Photos (already newest first) in runs of the same day by sortTime.
export function groupByDay(photos: Photo[], now: Date = new Date()): PhotoDay[] {
  const days: PhotoDay[] = [];
  for (const photo of photos) {
    const date = new Date(photo.sortTime * 1000);
    const key = dayKey(date);
    const last = days[days.length - 1];
    if (last?.key === key) last.photos.push(photo);
    else days.push({ key, title: dayHeading(date, now), photos: [photo] });
  }
  return days;
}

// "Expires in 12 days", or in hours when it's under a day away.
export function expiresIn(expiresAt: number, nowSeconds: number = Date.now() / 1000): string {
  const left = expiresAt - nowSeconds;
  if (left <= 0) return 'Expiring now';
  if (left >= DAY) {
    const days = Math.ceil(left / DAY);
    return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
  }
  const hours = Math.max(1, Math.ceil(left / HOUR));
  return `Expires in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

// "3:05 pm"
export function formatClock(date: Date): string {
  const h = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${minutes} ${h < 12 ? 'am' : 'pm'}`;
}

// "Monday 2 November, 3:05 pm" ("Today, 3:05 pm", "Yesterday, …").
export function formatWhen(unixSeconds: number, now: Date = new Date()): string {
  const date = new Date(unixSeconds * 1000);
  return `${dayHeading(date, now)}, ${formatClock(date)}`;
}

// Where a photo goes in the stream: newest sortTime first, then newest ID first.
export function compareStream(a: Photo, b: Photo): number {
  return b.sortTime - a.sortTime || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

// The stream with this photo added in its place (or replaced if it's already there).
export function insertPhoto(photos: Photo[], photo: Photo): Photo[] {
  return [...photos.filter((p) => p.id !== photo.id), photo].sort(compareStream);
}

// Adds a page's photos to those already loaded, skipping any seen twice (a photo added
// while paging shifts the pages).
export function appendPage(photos: Photo[], page: Photo[]): Photo[] {
  const seen = new Set(photos.map((p) => p.id));
  return [...photos, ...page.filter((p) => !seen.has(p.id))];
}
