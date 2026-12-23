/** The unit's photos as the page holds them. The same rules as app/src/photos. */
import { DAY_SECONDS, dateToDay } from "../meetings/time";

export interface Photo {
  readonly id: string;
  /** When it was taken, if the file said so (Unix seconds, as are the rest). */
  readonly takenAt: number | null | undefined;
  /** When it was taken, else when it was added: what the photos are ordered by. */
  readonly sortTime: number;
  readonly createdAt: number;
  /** The person ID of whoever added it. */
  readonly createdBy: string | null | undefined;
  readonly expiresAt: number;
  readonly thumbUrl: string | null | undefined;
  readonly fullUrl: string | null | undefined;
}

export interface PhotoPage {
  readonly nodes: readonly Photo[];
  readonly endCursor: string | null | undefined;
  readonly hasNextPage: boolean;
}

/** Newest first, then by ID, as the API orders them. */
function compare(a: Photo, b: Photo): number {
  return b.sortTime - a.sortTime || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

/** With `photo` in its place, or replaced if it's already there. */
export function insertPhoto(page: PhotoPage, photo: Photo): PhotoPage {
  const others = page.nodes.filter((p) => p.id !== photo.id);
  return { ...page, nodes: [...others, photo].sort(compare) };
}

/** With the page after it. One added meanwhile moves the pages, so some may repeat. */
export function appendPage(page: PhotoPage, next: PhotoPage): PhotoPage {
  const seen = new Set(page.nodes.map((p) => p.id));
  return {
    ...next,
    nodes: [...page.nodes, ...next.nodes.filter((p) => !seen.has(p.id))],
  };
}

/**
 * With its newest photos read again, keeping the older ones already loaded. If so many
 * were added that the two don't meet, only the newest, as those between are missing.
 */
export function refreshNewest(page: PhotoPage, newest: PhotoPage): PhotoPage {
  const last = newest.nodes.at(-1);
  if (!last || !newest.hasNextPage) return newest;
  const known = new Set(page.nodes.map((p) => p.id));
  if (!newest.nodes.some((p) => known.has(p.id))) return newest;
  const older = page.nodes.filter((p) => compare(last, p) < 0);
  if (older.length === 0) return newest;
  return { ...page, nodes: [...newest.nodes, ...older] };
}

const dayFormat = new Intl.DateTimeFormat("en-AU", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

function dayHeading(date: Date, now: Date): string {
  const day = dateToDay(date);
  if (day === dateToDay(now)) return "Today";
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
  );
  if (day === dateToDay(yesterday)) return "Yesterday";
  const text = dayFormat.format(date).replace(",", "");
  return date.getFullYear() === now.getFullYear()
    ? text
    : `${text} ${date.getFullYear()}`;
}

export interface PhotoDay {
  readonly day: string;
  readonly title: string;
  readonly photos: Photo[];
}

/** The photos under a heading for each day, in the browser's time zone. */
export function groupByDay(
  photos: readonly Photo[],
  now: Date = new Date(),
): PhotoDay[] {
  const days: PhotoDay[] = [];
  for (const photo of photos) {
    const date = new Date(photo.sortTime * 1000);
    const day = dateToDay(date);
    const last = days.at(-1);
    if (last?.day === day) last.photos.push(photo);
    else days.push({ day, title: dayHeading(date, now), photos: [photo] });
  }
  return days;
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** "Expires in 12 days", or in hours when it's under a day away. */
export function expiresText(expiresAt: number, now: number): string {
  const left = expiresAt - now;
  if (left <= 0) return "Expiring now";
  return `Expires in ${
    left >= DAY_SECONDS
      ? plural(Math.ceil(left / DAY_SECONDS), "day")
      : plural(Math.ceil(left / 3600), "hour")
  }`;
}

/** How few photos the unit can have left to add today before it's worth saying. */
const LOW_REMAINING = 20;

export function remainingText(remaining: number): string | null {
  if (remaining <= 0)
    return "This unit has added 100 photos today. Try again tomorrow.";
  if (remaining <= LOW_REMAINING)
    return `This unit can add ${plural(remaining, "more photo")} today.`;
  return null;
}
