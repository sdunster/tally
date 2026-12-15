import { timeText } from '@/calendar/time';

import type { AgendaItem, Meeting, MeetingDetail, MeetingStatus } from './types';

// How often a meeting is re-read while its screen is shown.
export const POLL_MS = 15_000;

// What the meeting screen offers for a meeting in each status.
export type MeetingActions = {
  // "Start meeting", for a planned one.
  canStart: boolean;
  // "Reopen" a finished one (it starts again, keeping when it first started).
  canReopen: boolean;
  // "Finish meeting", while it is under way.
  canFinish: boolean;
  // It is under way: the timer runs and the screen stays on.
  running: boolean;
};

export function meetingActions(status: MeetingStatus): MeetingActions {
  return {
    canStart: status === 'PLANNED',
    canReopen: status === 'FINISHED',
    canFinish: status === 'IN_PROGRESS',
    running: status === 'IN_PROGRESS',
  };
}

// Others add to an agenda before the meeting as well as during it, but not once it's over.
export const shouldPoll = (status: MeetingStatus): boolean => status !== 'FINISHED';

// The running meeting's timer: minutes and seconds ("12:05"), then from an hour, hours and
// minutes ("1:05").
export function timerText(from: number, to: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const seconds = Math.max(0, to - from);
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}:${pad(seconds % 60)}` : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "7:32 pm" for a time today, "Tue 7:32 pm" for another day.
function clock(unixSeconds: number, now: Date): string {
  const d = new Date(unixSeconds * 1000);
  return sameDay(d, now) ? timeText(unixSeconds) : `${WEEKDAYS[d.getDay()]} ${timeText(unixSeconds)}`;
}

// The line under the status of a started meeting: "Started 7:32 pm", or once finished
// "Started 7:32 pm · finished 9:05 pm". Null for a planned one.
export function runLine(meeting: Pick<Meeting, 'startedAt' | 'finishedAt'>, now: Date = new Date()): string | null {
  if (meeting.startedAt === null) return null;
  const started = `Started ${clock(meeting.startedAt, now)}`;
  return meeting.finishedAt === null ? started : `${started} · finished ${clock(meeting.finishedAt, now)}`;
}

// The meeting as just read (`next`) kept from going backwards: a read that was slow can arrive
// after a change this device made, and must not show the older topic (or meeting) again.
export function mergeMeeting(prev: MeetingDetail | null, next: MeetingDetail): MeetingDetail {
  if (!prev || prev.id !== next.id) return next;
  const items = next.items.map((item) => {
    const had = prev.items.find((i) => i.id === item.id);
    return had && had.version > item.version ? had : item;
  });
  return prev.version > next.version ? { ...prev, items } : { ...next, items };
}

// The meeting with one topic replaced by `item`, if that is newer than what it lists.
export function withItem(meeting: MeetingDetail, item: AgendaItem): MeetingDetail {
  return {
    ...meeting,
    items: meeting.items.map((i) => (i.id === item.id && item.version >= i.version ? item : i)),
  };
}

// Whether a new item is nobody's until someone says whose it is. Beforehand it is usually to
// be raised by whoever adds it; once the meeting has started, one person is writing down what
// everyone says.
export function nobodysByDefault(status: MeetingStatus): boolean {
  return status !== 'PLANNED';
}
