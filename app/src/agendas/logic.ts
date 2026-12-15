import { dayText, timeText } from '@/calendar/time';

import { personName } from '@/oncall/types';
import { preview } from '@/sopnotes/logic';

import type { AgendaItemSummary, Meeting, MeetingInput, MeetingStatus } from './types';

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

// What's wrong with a meeting, if anything: the API's rules, checked before saving.
export function meetingProblem(input: MeetingInput): string | null {
  if (!input.title.trim()) return 'Give the meeting a title.';
  if (input.title.trim().length > MAX_TITLE) return `The title can be at most ${MAX_TITLE} characters.`;
  if (input.description.trim().length > MAX_DESCRIPTION) {
    return `The description can be at most ${MAX_DESCRIPTION} characters.`;
  }
  return null;
}

// The time picked in place of a recorded one; undefined when it's the same. The pickers have no
// seconds, so one put back to the same minute is no correction.
export function corrected(recorded: number | null, picked: number | null): number | undefined {
  if (recorded === null || picked === null) return undefined;
  return Math.floor(picked / 60) === Math.floor(recorded / 60) ? undefined : picked;
}

// What's wrong with corrected times, if anything, as the API has it.
export function timesProblem(
  meeting: Pick<Meeting, 'startedAt' | 'finishedAt'>,
  input: Pick<MeetingInput, 'startedAt' | 'finishedAt'>,
  now: number = Math.floor(Date.now() / 1000),
): string | null {
  if (input.startedAt === undefined && input.finishedAt === undefined) return null;
  const started = input.startedAt ?? meeting.startedAt;
  const finished = input.finishedAt ?? meeting.finishedAt;
  if ((input.startedAt ?? 0) > now) return 'The meeting can’t have started in the future.';
  if ((input.finishedAt ?? 0) > now) return 'The meeting can’t have finished in the future.';
  if (started !== null && finished !== null && finished < started) {
    return 'The meeting can’t finish before it started.';
  }
  return null;
}

// Agenda topics.

// The API's limit on a topic's text; the Markdown counts toward it.
export const MAX_ITEM_TEXT = 20000;

// How much of a topic's first line names it where there is little room (the API's rule too).
const TITLE_CHARS = 100;

// A meeting's topics in agenda order: by position, then when they were added.
export function orderItems<T extends Pick<AgendaItemSummary, 'id' | 'position' | 'createdAt'>>(items: T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

export function sameOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

// "1 topic", "4 topics"; null for none.
export function topicCount(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? '1 topic' : `${count} topics`;
}

// A meeting's row on the list: "Tue 7:30 pm · 4 topics".
export function rowWhen(meeting: Meeting): string {
  return [shortWhen(meeting.startsAt), topicCount(meeting.items.length)].filter(Boolean).join(' · ');
}

// The name shown for a topic's presenter, or null when it has none.
export function presenterName(item: Pick<AgendaItemSummary, 'presenter' | 'presenterId'>): string | null {
  if (!item.presenter && !item.presenterId) return null;
  return (item.presenter && personName(item.presenter)) || 'A member';
}

// The name of the first item a topic links, for a topic with no text; only a topic loaded in
// full has them.
type NamedLinks = {
  tasks?: { title: string }[];
  equipment?: { name: string }[];
  onCallRoles?: { name: string }[];
  notes?: { title: string }[];
  documents?: { title: string }[];
  calendarEvents?: { event: { title: string } }[];
  reservations?: { equipment: { name: string }[] }[];
};

// What a topic is called where only a name fits (a label, a confirmation): the first line of
// its text as plain text, cut at 100 characters; else the name of the first thing it links;
// else "Topic 3".
export function itemTitle(item: Pick<AgendaItemSummary, 'text'> & NamedLinks, number: number): string {
  const { line } = preview(item.text);
  if (!line) {
    const linked =
      item.tasks?.[0]?.title ??
      item.equipment?.[0]?.name ??
      item.onCallRoles?.[0]?.name ??
      item.notes?.[0]?.title ??
      item.documents?.[0]?.title ??
      item.calendarEvents?.[0]?.event.title ??
      item.reservations?.[0]?.equipment[0]?.name;
    return linked?.trim() || `Topic ${number}`;
  }
  return line.length > TITLE_CHARS ? `${line.slice(0, TITLE_CHARS).trimEnd()}…` : line;
}
