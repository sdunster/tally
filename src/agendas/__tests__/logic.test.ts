import { defaultStart, fullWhen, meetingProblem, shortWhen, splitMeetings, startOfDay, tileParts } from '../logic';
import type { Meeting } from '../types';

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

  it('keeps to SESLogin’s limits', () => {
    expect(meetingProblem({ ...ok, title: 'x'.repeat(201) })).toMatch(/200/);
    expect(meetingProblem({ ...ok, description: 'x'.repeat(5001) })).toMatch(/5000/);
  });
});
