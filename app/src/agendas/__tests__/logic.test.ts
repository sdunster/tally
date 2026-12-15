import {
  defaultStart,
  fullWhen,
  itemTitle,
  corrected,
  meetingProblem,
  orderItems,
  presenterName,
  rowWhen,
  sameOrder,
  shortWhen,
  splitMeetings,
  startOfDay,
  tileParts,
  timesProblem,
  topicCount,
} from '../logic';
import type { AgendaItemSummary, Meeting } from '../types';

// Local times, so the tests pass in any time zone.
const at = (month: number, day: number, hour = 19, minute = 30) =>
  Math.floor(new Date(2026, month - 1, day, hour, minute).getTime() / 1000);
const NOW = new Date(2026, 10, 7, 10, 30); // Sat 7 Nov 2026, 10:30 am

function meeting(id: string, startsAt: number, extra: Partial<Meeting> = {}): Meeting {
  return {
    id,
    locationId: 'unit',
    title: id,
    description: '',
    startsAt,
    startedAt: null,
    finishedAt: null,
    status: 'PLANNED',
    items: [],
    version: 1,
    createdBy: null,
    updatedBy: null,
    ...extra,
  };
}

describe('startOfDay', () => {
  it('is local midnight', () => {
    expect(startOfDay(NOW)).toBe(at(11, 7, 0, 0));
  });
});

describe('splitMeetings', () => {
  const today = startOfDay(NOW);

  it('puts today and later in Upcoming, oldest first, and earlier ones in Past, newest first', () => {
    const { upcoming, past } = splitMeetings(
      [
        meeting('later', at(12, 2)),
        meeting('older', at(10, 7)),
        meeting('today-early', at(11, 7, 8, 0)),
        meeting('old', at(9, 1)),
        meeting('soon', at(11, 18)),
        meeting('yesterday', at(11, 6)),
      ],
      today,
    );
    expect(upcoming.map((m) => m.id)).toEqual(['today-early', 'soon', 'later']);
    expect(past.map((m) => m.id)).toEqual(['yesterday', 'older', 'old']);
  });

  it('shows a meeting in progress first, wherever it started', () => {
    const { upcoming, past } = splitMeetings(
      [
        meeting('soon', at(11, 8)),
        meeting('running', at(11, 6, 23, 0), { status: 'IN_PROGRESS', startedAt: at(11, 6, 23, 0) }),
        meeting('done', at(11, 6), { status: 'FINISHED' }),
      ],
      today,
    );
    expect(upcoming.map((m) => m.id)).toEqual(['running', 'soon']);
    expect(past.map((m) => m.id)).toEqual(['done']);
  });

  it('keeps a finished meeting from today in Upcoming, and drops duplicates', () => {
    const m = meeting('a', at(11, 7, 9, 0), { status: 'FINISHED' });
    const { upcoming, past } = splitMeetings([m, m], today);
    expect(upcoming).toEqual([m]);
    expect(past).toEqual([]);
  });

  it('handles none', () => {
    expect(splitMeetings([], today)).toEqual({ upcoming: [], past: [] });
  });
});

describe('formatting', () => {
  it('shows the date tile', () => {
    expect(tileParts(at(11, 18))).toEqual({ month: 'NOV', day: '18' });
  });

  it('shows a short time', () => {
    expect(shortWhen(at(11, 17))).toBe('Tue 7:30 pm');
  });

  it('shows the full time, with the year when it is not this one', () => {
    expect(fullWhen(at(11, 17), NOW)).toBe('Tue 17 Nov · 7:30 pm');
    expect(fullWhen(new Date(2027, 0, 5, 9, 0).getTime() / 1000, NOW)).toBe('Tue 5 Jan 2027 · 9:00 am');
  });

  it('starts a new meeting at the next whole hour', () => {
    expect(defaultStart(NOW)).toBe(at(11, 7, 11, 0));
  });
});

describe('meetingProblem', () => {
  const ok = { title: 'Monthly meeting', description: '', startsAt: at(11, 17) };

  it('accepts a titled meeting', () => {
    expect(meetingProblem(ok)).toBeNull();
  });

  it('wants a title', () => {
    expect(meetingProblem({ ...ok, title: '   ' })).toMatch(/title/);
  });

  it('keeps to the API’s limits', () => {
    expect(meetingProblem({ ...ok, title: 'x'.repeat(201) })).toMatch(/200/);
    expect(meetingProblem({ ...ok, description: 'x'.repeat(5001) })).toMatch(/5000/);
  });
});

describe('corrected times', () => {
  const started = at(11, 6, 19, 5);
  const finished = at(11, 6, 21, 0);
  const now = at(11, 7);

  it('counts only a time that is recorded and picked differently', () => {
    expect(corrected(started + 20, started)).toBeUndefined();
    expect(corrected(started, null)).toBeUndefined();
    expect(corrected(null, started)).toBeUndefined();
    expect(corrected(started, started - 60)).toBe(started - 60);
  });

  it('keeps them in order and in the past', () => {
    const meeting = { startedAt: started, finishedAt: finished };
    expect(timesProblem(meeting, {}, now)).toBeNull();
    expect(timesProblem(meeting, { finishedAt: finished - 60 }, now)).toBeNull();
    expect(timesProblem(meeting, { startedAt: finished + 60 }, now)).toMatch(/before it started/);
    expect(timesProblem(meeting, { startedAt: finished + 60, finishedAt: finished + 120 }, now)).toBeNull();
    expect(timesProblem(meeting, { finishedAt: now + 60 }, now)).toMatch(/future/);
    expect(timesProblem({ startedAt: started, finishedAt: null }, { startedAt: now + 60 }, now)).toMatch(/future/);
  });
});

function topic(id: string, position: number, extra: Partial<AgendaItemSummary> = {}): AgendaItemSummary {
  return {
    id,
    meetingId: 'm',
    text: id,
    presenter: { kind: 'MEMBER', id: 'bob', name: 'Bob Brown' },
    presenterId: 'bob',
    position,
    createdBy: 'Bob Brown',
    createdById: 'bob',
    createdAt: 100,
    version: 1,
    taskIds: [],
    equipmentIds: [],
    onCallRoleIds: [],
    photoAssetIds: [],
    noteIds: [],
    documentIds: [],
    calendarEventIds: [],
    reservationIds: [],
    ...extra,
  };
}

describe('topics', () => {
  it('orders by position, then when they were added', () => {
    const items = [topic('c', 2, { createdAt: 5 }), topic('b', 2, { createdAt: 3 }), topic('a', 1)];
    expect(orderItems(items).map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(items.map((i) => i.id)).toEqual(['c', 'b', 'a']);
  });

  it('compares orders', () => {
    expect(sameOrder(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameOrder(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(sameOrder(['a'], ['a', 'b'])).toBe(false);
  });

  it('counts topics', () => {
    expect(topicCount(0)).toBeNull();
    expect(topicCount(1)).toBe('1 topic');
    expect(topicCount(4)).toBe('4 topics');
  });

  it('adds the topic count to a meeting’s time', () => {
    const none = meeting('a', at(11, 17));
    expect(rowWhen(none)).toBe('Tue 7:30 pm');
    expect(rowWhen({ ...none, items: [topic('a', 1), topic('b', 2)] })).toBe('Tue 7:30 pm · 2 topics');
  });

  it('names the presenter', () => {
    expect(presenterName(topic('a', 1))).toBe('Bob Brown');
    expect(presenterName({ presenter: null, presenterId: 'gone' })).toBe('A member');
    expect(presenterName({ presenter: null, presenterId: null })).toBeNull();
  });

  it('names a topic by the first line of its text', () => {
    expect(itemTitle({ text: '## Vehicle servicing\n\nWho drives it?' }, 2)).toBe('Vehicle servicing');
    expect(itemTitle({ text: '**Roster** for [December](https://example.com)' }, 2)).toBe('Roster for December');
    expect(itemTitle({ text: 'x'.repeat(150) }, 2)).toBe(`${'x'.repeat(100)}…`);
    expect(itemTitle({ text: '  \n ' }, 3)).toBe('Topic 3');
    expect(itemTitle({ text: '', equipment: [{ name: 'KMA45' }] }, 3)).toBe('KMA45');
  });
});
