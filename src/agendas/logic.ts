import { dayText, timeText } from '@/calendar/time';

import type { Meeting, MeetingInput, MeetingStatus } from './types';

export const MAX_TITLE = 200;
export const MAX_DESCRIPTION = 5000;

// How many past meetings the list loads.
export const PAST_LIMIT = 30;

// Written out by hand: Intl's dates differ between Hermes, browsers and Node.
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Midnight at the start of `now`'s local day, in Unix seconds.
export function startOfDay(now: Date = new Date()): number {
  return Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000);
}

export type MeetingLists = {
  // A meeting under way first, then those from today on, oldest first.
  upcoming: Meeting[];
  // Earlier ones, newest first.
  past: Meeting[];
};

// Splits a unit's meetings into Upcoming and Past. A meeting that is in progress is always
// Upcoming and first, even if it started before today (say it ran past midnight).
export function splitMeetings(meetings: Meeting[], todayStart: number): MeetingLists {
  const byId = new Map(meetings.map((m) => [m.id, m]));
  const all = [...byId.values()];
  const inProgress = all.filter((m) => m.status === 'IN_PROGRESS').sort((a, b) => a.startsAt - b.startsAt);
  const rest = all.filter((m) => m.status !== 'IN_PROGRESS');
  return {
    upcoming: [...inProgress, ...rest.filter((m) => m.startsAt >= todayStart).sort((a, b) => a.startsAt - b.startsAt)],
    past: rest.filter((m) => m.startsAt < todayStart).sort((a, b) => b.startsAt - a.startsAt),
  };
}

export const STATUS_LABEL: Record<MeetingStatus, string> = {
  PLANNED: 'Planned',
  IN_PROGRESS: 'In progress',
  FINISHED: 'Finished',
};

// The date tile's two lines: "NOV" and "18".
export function tileParts(unixSeconds: number): { month: string; day: string } {
  const d = new Date(unixSeconds * 1000);
  return { month: MONTHS[d.getMonth()], day: String(d.getDate()) };
}

// "Tue 7:30 pm".
export function shortWhen(unixSeconds: number): string {
  return `${WEEKDAYS[new Date(unixSeconds * 1000).getDay()]} ${timeText(unixSeconds)}`;
}

// "Tue 18 Nov · 7:30 pm", with the year when it isn't this one.
export function fullWhen(unixSeconds: number, now: Date = new Date()): string {
  const d = new Date(unixSeconds * 1000);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `${dayText(day, today)} · ${timeText(unixSeconds)}`;
}

// The next whole hour after `now`, in Unix seconds: where a new meeting starts by default.
export function defaultStart(now: Date = new Date()): number {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return Math.floor(d.getTime() / 1000);
}

// What's wrong with a meeting, if anything: SESLogin's rules, checked before saving.
export function meetingProblem(input: MeetingInput): string | null {
  if (!input.title.trim()) return 'Give the meeting a title.';
  if (input.title.trim().length > MAX_TITLE) return `The title can be at most ${MAX_TITLE} characters.`;
  if (input.description.trim().length > MAX_DESCRIPTION) {
    return `The description can be at most ${MAX_DESCRIPTION} characters.`;
  }
  return null;
}
