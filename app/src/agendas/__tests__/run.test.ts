import { timeText } from '@/calendar/time';

import { meetingActions, mergeMeeting, runLine, shouldPoll, timerText, withItem } from '../run';
import type { AgendaItem, MeetingDetail } from '../types';

const at = (day: number, hour: number, minute = 0) =>
  Math.floor(new Date(2026, 10, day, hour, minute).getTime() / 1000);
const NOW = new Date(2026, 10, 7, 21, 0);

function summary(id: string, version: number, text = ''): AgendaItem {
  return {
    id,
    meetingId: 'm',
    text,
    presenter: null,
    presenterId: 'p',
    position: 1,
    createdBy: null,
    createdById: null,
    createdAt: 1,
    version,
    taskIds: [],
    equipmentIds: [],
    onCallRoleIds: [],
    photoAssetIds: [],
    noteIds: [],
    documentIds: [],
    calendarEventIds: [],
    reservationIds: [],
    locationId: 'u',
    updatedAt: 1,
    updatedBy: null,
    tasks: [],
    equipment: [],
    onCallRoles: [],
    photos: [],
    notes: [],
    documents: [],
    calendarEvents: [],
    reservations: [],
  };
}

function meeting(version: number, items: AgendaItem[]): MeetingDetail {
  return {
    id: 'm',
    locationId: 'u',
    title: 'Monthly',
    description: '',
    startsAt: at(7, 19),
    startedAt: null,
    finishedAt: null,
    status: 'PLANNED',
    items,
    version,
    createdBy: null,
    updatedBy: null,
  };
}

describe('meetingActions', () => {
  it('offers Start on a planned meeting, and nothing of a running one', () => {
    expect(meetingActions('PLANNED')).toEqual({
      canStart: true,
      canReopen: false,
      canFinish: false,
      running: false,
    });
  });

  it('offers Finish, running topics while it is under way', () => {
    expect(meetingActions('IN_PROGRESS')).toEqual({
      canStart: false,
      canReopen: false,
      canFinish: true,
      running: true,
    });
  });

  it('offers Reopen on a finished one', () => {
    expect(meetingActions('FINISHED')).toEqual({
      canStart: false,
      canReopen: true,
      canFinish: false,
      running: false,
    });
  });
});

describe('shouldPoll', () => {
  it('reads a meeting again until it is finished', () => {
    expect(shouldPoll('PLANNED')).toBe(true);
    expect(shouldPoll('IN_PROGRESS')).toBe(true);
    expect(shouldPoll('FINISHED')).toBe(false);
  });
});

describe('timerText', () => {
  it('counts minutes and seconds, then hours and minutes', () => {
    expect(timerText(100, 100)).toBe('0:00');
    expect(timerText(0, 725)).toBe('12:05');
    expect(timerText(0, 3599)).toBe('59:59');
    expect(timerText(0, 3600)).toBe('1:00');
    expect(timerText(0, 3900)).toBe('1:05');
    // The phone's clock is a little behind.
    expect(timerText(100, 98)).toBe('0:00');
  });
});

describe('runLine', () => {
  it('is null before the meeting starts', () => {
    expect(runLine({ startedAt: null, finishedAt: null }, NOW)).toBeNull();
  });

  it('says when it started', () => {
    expect(runLine({ startedAt: at(7, 19, 32), finishedAt: null }, NOW)).toBe(`Started ${timeText(at(7, 19, 32))}`);
  });

  it('names the day of one started on another', () => {
    expect(runLine({ startedAt: at(6, 19, 32), finishedAt: null }, NOW)).toBe(`Started Fri ${timeText(at(6, 19, 32))}`);
  });

  it('adds when it finished', () => {
    expect(runLine({ startedAt: at(7, 19, 32), finishedAt: at(7, 20, 45) }, NOW)).toBe(
      `Started ${timeText(at(7, 19, 32))} · finished ${timeText(at(7, 20, 45))}`,
    );
  });
});

describe('mergeMeeting', () => {
  it('takes a newer read', () => {
    const next = meeting(2, [summary('a', 2, 'new')]);
    expect(mergeMeeting(meeting(1, [summary('a', 1)]), next)).toEqual(next);
  });

  it('keeps a topic saved here over an older read of it', () => {
    const merged = mergeMeeting(meeting(1, [summary('a', 5, 'mine')]), meeting(1, [summary('a', 4, 'old')]));
    expect(merged.items[0].text).toBe('mine');
  });

  it('takes topics added or removed by the read, and other topics as read', () => {
    const merged = mergeMeeting(
      meeting(1, [summary('a', 1), summary('gone', 1)]),
      meeting(1, [summary('a', 2), summary('b', 1)]),
    );
    expect(merged.items.map((i) => `${i.id}:${i.version}`)).toEqual(['a:2', 'b:1']);
  });

  it('keeps a meeting saved here over an older read of it', () => {
    const prev = { ...meeting(3, []), title: 'Mine' };
    expect(mergeMeeting(prev, meeting(2, [])).title).toBe('Mine');
  });
});

describe('withItem', () => {
  const full = (version: number, text: string) => summary('a', version, text);

  it('replaces the topic the meeting lists with a newer one', () => {
    const next = withItem(meeting(1, [summary('a', 1), summary('b', 1)]), full(2, 'Done'));
    expect(next.items.map((i) => i.version)).toEqual([2, 1]);
    expect(next.items[0].text).toBe('Done');
  });

  it('leaves a topic it lists newer than the one given', () => {
    const next = withItem(meeting(1, [summary('a', 3, 'newer')]), full(2, 'older'));
    expect(next.items[0].text).toBe('newer');
  });
});
