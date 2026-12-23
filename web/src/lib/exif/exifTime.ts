/* eslint-disable no-useless-escape -- copied from the app (see index.ts) */
import type { RawExif } from "./types";

const DAY = 86_400;
const YEAR = 365 * DAY;

// Matches the server: a taken-at time later than a day from now, or more than five years
// ago, is dropped.
export function sanitiseTakenAt(
  seconds: number | undefined,
  nowSeconds: number,
): number | undefined {
  if (seconds == null || !Number.isFinite(seconds)) return undefined;
  if (seconds > nowSeconds + DAY || seconds < nowSeconds - 5 * YEAR)
    return undefined;
  return Math.floor(seconds);
}

// "YYYY:MM:DD HH:MM:SS" with an optional "+10:00" / "-03:30" / "Z" offset to Unix seconds.
// Without an offset the time is the phone's current time zone's. Undefined if it is not a
// real date (cameras write zeros when the clock was never set).
export function parseExifDate(
  date: string | undefined,
  offset?: string,
): number | undefined {
  const m = /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(
    date?.trim() ?? "",
  );
  if (!m) return undefined;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  if (
    y < 1990 ||
    mo < 1 ||
    mo > 12 ||
    d < 1 ||
    d > 31 ||
    h > 23 ||
    mi > 59 ||
    s > 60
  )
    return undefined;

  const off = /^([+-])(\d{2}):?(\d{2})$/.exec(offset?.trim() ?? "");
  if (off) {
    const minutes =
      (Number(off[2]) * 60 + Number(off[3])) * (off[1] === "-" ? -1 : 1);
    const utc = Date.UTC(y, mo - 1, d, h, mi, s) / 1000 - minutes * 60;
    return Number.isNaN(utc) ? undefined : utc;
  }
  const local = new Date(y, mo - 1, d, h, mi, s).getTime() / 1000;
  return Number.isNaN(local) ? undefined : local;
}

// When the photo was taken: DateTimeOriginal, else DateTimeDigitized, else DateTime, each
// with its own offset tag when the file has one.
export function takenAtFromExif(
  exif: RawExif,
  nowSeconds: number,
): number | undefined {
  const candidates: [string | undefined, string | undefined][] = [
    [exif.dateTimeOriginal, exif.offsetTimeOriginal],
    [exif.dateTimeDigitized, exif.offsetTimeDigitized],
    [exif.dateTime, exif.offsetTime],
  ];
  for (const [date, offset] of candidates) {
    const parsed = parseExifDate(date, offset);
    if (parsed !== undefined) return sanitiseTakenAt(parsed, nowSeconds);
  }
  return undefined;
}
