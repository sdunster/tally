import { addDays, dayToDate } from '@/tasks/dates';

import type { AvailabilityAnswer, AvailabilityEntry, AvailabilityMember, AvailabilityStatus, Part } from './types';

// How many days Availability shows, starting today.
export const DAYS_SHOWN = 14;
export const MAX_NOTE = 200;

// In the order they're offered and listed.
export const STATUSES: AvailabilityStatus[] = ['AVAILABLE', 'IF_NEEDED', 'UNAVAILABLE'];

export const STATUS_LABELS: Record<AvailabilityStatus, string> = {
  AVAILABLE: 'Available',
  IF_NEEDED: 'If needed',
  UNAVAILABLE: 'Unavailable',
};

export const PART_LABELS: Record<Part, string> = { day: 'Day', night: 'Night' };

const NO_ANSWER: AvailabilityAnswer = { day: null, night: null, note: '' };

// The days shown: `count` of them from `today`.
export function upcomingDays(today: string, count: number = DAYS_SHOWN): string[] {
  return Array.from({ length: count }, (_, i) => addDays(today, i));
}

// "Mon 16 Nov" (with the year when it isn't this one), for today and tomorrow too.
export function formatFullDay(day: string, today: string): string {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return dayToDate(day).toLocaleDateString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function isBlank(answer: AvailabilityAnswer): boolean {
  return !answer.day && !answer.night && !answer.note;
}

// What you've said about a date; nothing in it when you haven't.
export function myAnswer(entries: AvailabilityEntry[], date: string): AvailabilityAnswer {
  const mine = entries.find((e) => e.isMine && e.date === date);
  return mine ? { day: mine.day, night: mine.night, note: mine.note } : NO_ANSWER;
}

// `entries` with your answer for `date` replaced by `answer`, or taken out when there's
// nothing in it. `me` names you in an entry made here, before the server has sent its own.
export function withMyAnswer(
  entries: AvailabilityEntry[],
  date: string,
  answer: AvailabilityAnswer,
  me: AvailabilityMember,
  now: number,
): AvailabilityEntry[] {
  const existing = entries.find((e) => e.isMine && e.date === date);
  const rest = entries.filter((e) => e !== existing);
  if (isBlank(answer)) return rest;
  const mine: AvailabilityEntry = {
    personId: existing?.personId ?? me.personId,
    name: existing?.name ?? me.name,
    isMine: true,
    date,
    ...answer,
    updatedAt: now,
  };
  return [...rest, mine];
}

export type StatusCounts = Record<AvailabilityStatus, number>;

// How many members gave each answer for part of a date.
export function countPart(entries: AvailabilityEntry[], date: string, part: Part): StatusCounts {
  const counts: StatusCounts = { AVAILABLE: 0, IF_NEEDED: 0, UNAVAILABLE: 0 };
  for (const e of entries) {
    const status = e.date === date ? e[part] : null;
    if (status) counts[status]++;
  }
  return counts;
}

// "4 available, 1 if needed", "None available" once someone has answered, or null when
// nobody has.
export function summarise(counts: StatusCounts): string | null {
  if (counts.AVAILABLE + counts.IF_NEEDED + counts.UNAVAILABLE === 0) return null;
  const parts: string[] = [];
  if (counts.AVAILABLE) parts.push(`${counts.AVAILABLE} available`);
  if (counts.IF_NEEDED) parts.push(`${counts.IF_NEEDED} if needed`);
  return parts.length ? parts.join(', ') : 'None available';
}

export type PartRow = { personId: string; name: string; note: string; isMine: boolean };

export type PartGroups = Record<AvailabilityStatus, PartRow[]> & {
  // Members who haven't answered this part.
  noAnswer: PartRow[];
};

const byName = (a: PartRow, b: PartRow) => a.name.localeCompare(b.name) || a.personId.localeCompare(b.personId);

// Who gave each answer for part of a date, and who hasn't answered, each by name. A note
// shows wherever its member is listed.
export function groupPart(
  members: AvailabilityMember[],
  entries: AvailabilityEntry[],
  date: string,
  part: Part,
): PartGroups {
  const groups: PartGroups = { AVAILABLE: [], IF_NEEDED: [], UNAVAILABLE: [], noAnswer: [] };
  const seen = new Map<string, AvailabilityEntry>();
  for (const e of entries) {
    if (e.date !== date) continue;
    seen.set(e.personId, e);
    const status = e[part];
    if (status) groups[status].push({ personId: e.personId, name: e.name, note: e.note, isMine: e.isMine });
  }
  for (const m of members) {
    const entry = seen.get(m.personId);
    if (entry?.[part]) continue;
    groups.noAnswer.push({
      personId: m.personId,
      name: m.name,
      note: entry?.note ?? '',
      isMine: entry?.isMine ?? false,
    });
  }
  for (const rows of Object.values(groups)) rows.sort(byName);
  return groups;
}

// How many members have answered either part of a date.
export function answeredCount(entries: AvailabilityEntry[], date: string): number {
  return entries.filter((e) => e.date === date && (e.day || e.night)).length;
}

// The unit and date in a notification's target, `<locationId>:<YYYY-MM-DD>`.
export function parseTarget(targetId: string): { locationId: string; date: string } | null {
  const at = targetId.lastIndexOf(':');
  const date = targetId.slice(at + 1);
  if (at <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return { locationId: targetId.slice(0, at), date };
}
