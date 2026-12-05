import { timeText } from '@/calendar/time';

import type { AgendaItem, AgendaItemSummary, Meeting, MeetingStatus } from './types';

// How often a meeting that is under way is re-read while its screen is shown.
export const POLL_MS = 15_000;

// What the meeting screen offers for a meeting in each status.
export type MeetingActions = {
  // "Start meeting" at the bottom of a planned meeting.
  canStart: boolean;
  // "Reopen" a finished one (it starts again, keeping when it first started).
  canReopen: boolean;
  // "Finish" in the header while it is under way.
  canFinish: boolean;
  // Topics expand into the in-meeting card, to write in.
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

// Poll only while the meeting is under way and the screen is in front of the member.
export const shouldPoll = (status: MeetingStatus, focused: boolean, appActive: boolean): boolean =>
  status === 'IN_PROGRESS' && focused && appActive;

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

// A topic as the meeting lists it, from the whole topic.
export function toSummary(item: AgendaItem): AgendaItemSummary {
  return {
    id: item.id,
    meetingId: item.meetingId,
    text: item.text,
    presenter: item.presenter,
    presenterId: item.presenterId,
    position: item.position,
    createdBy: item.createdBy,
    createdById: item.createdById,
    createdAt: item.createdAt,
    version: item.version,
    taskIds: item.taskIds,
    equipmentIds: item.equipmentIds,
    onCallRoleIds: item.onCallRoleIds,
    photoAssetIds: item.photoAssetIds,
    noteIds: item.noteIds,
    documentIds: item.documentIds,
  };
}

// The meeting as just read (`next`) kept from going backwards: a read that was slow can arrive
// after a change this device made, and must not show the older topic (or meeting) again.
export function mergeMeeting(prev: Meeting | null, next: Meeting): Meeting {
  if (!prev || prev.id !== next.id) return next;
  const items = next.items.map((item) => {
    const had = prev.items.find((i) => i.id === item.id);
    return had && had.version > item.version ? had : item;
  });
  return prev.version > next.version ? { ...prev, items } : { ...next, items };
}

// The meeting with one topic replaced by `item`, if that is newer than what it lists.
export function withItem(meeting: Meeting, item: AgendaItem): Meeting {
  return {
    ...meeting,
    items: meeting.items.map((i) => (i.id === item.id && item.version >= i.version ? toSummary(item) : i)),
  };
}
