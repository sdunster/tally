import { appendPage, dayHeading, dayKey, expiresIn, formatClock, formatWhen, groupByDay, insertPhoto } from '../time';
import { local, photo } from '../testing/fixtures';

// Monday 2 November 2026, mid-afternoon.
const NOW = new Date(2026, 10, 2, 15, 30);

describe('dayHeading', () => {
  it('says Today and Yesterday', () => {
    expect(dayHeading(new Date(2026, 10, 2, 0, 5), NOW)).toBe('Today');
    expect(dayHeading(new Date(2026, 10, 1, 23, 59), NOW)).toBe('Yesterday');
  });

  it('names other days, with the year only when it is not this one', () => {
    expect(dayHeading(new Date(2026, 9, 30, 9), NOW)).toBe('Friday 30 October');
    expect(dayHeading(new Date(2026, 0, 1, 9), NOW)).toBe('Thursday 1 January');
    expect(dayHeading(new Date(2025, 11, 31, 9), NOW)).toBe('Wednesday 31 December 2025');
  });

  it('knows yesterday across a month boundary', () => {
    const first = new Date(2026, 10, 1, 10);
    expect(dayHeading(new Date(2026, 9, 31, 22), first)).toBe('Yesterday');
  });
});

describe('dayKey', () => {
  it('is the phone’s local date', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('groupByDay', () => {
  it('groups consecutive photos by the local day of sortTime', () => {
    const photos = [
      photo('a', local(2026, 11, 2, 14)),
      photo('b', local(2026, 11, 2, 9)),
      photo('c', local(2026, 11, 1, 20)),
      photo('d', local(2026, 10, 30, 8)),
    ];
    const days = groupByDay(photos, NOW);
    expect(days.map((d) => [d.title, d.photos.map((p) => p.id)])).toEqual([
      ['Today', ['a', 'b']],
      ['Yesterday', ['c']],
      ['Friday 30 October', ['d']],
    ]);
  });

  it('is empty for no photos', () => {
    expect(groupByDay([], NOW)).toEqual([]);
  });
});

describe('expiresIn', () => {
  const now = 1_000_000;
  it('counts days', () => {
    expect(expiresIn(now + 30 * 86400, now)).toBe('Expires in 30 days');
    expect(expiresIn(now + 29.2 * 86400, now)).toBe('Expires in 30 days');
    expect(expiresIn(now + 86400 + 10, now)).toBe('Expires in 2 days');
    expect(expiresIn(now + 86400, now)).toBe('Expires in 1 day');
  });

  it('counts hours under a day', () => {
    expect(expiresIn(now + 86399, now)).toBe('Expires in 24 hours');
    expect(expiresIn(now + 5 * 3600 - 60, now)).toBe('Expires in 5 hours');
    expect(expiresIn(now + 3600, now)).toBe('Expires in 1 hour');
    expect(expiresIn(now + 60, now)).toBe('Expires in 1 hour');
  });

  it('is expiring once the time has come', () => {
    expect(expiresIn(now, now)).toBe('Expiring now');
    expect(expiresIn(now - 5, now)).toBe('Expiring now');
  });
});

describe('formatClock / formatWhen', () => {
  it('uses a 12 hour clock', () => {
    expect(formatClock(new Date(2026, 10, 2, 0, 5))).toBe('12:05 am');
    expect(formatClock(new Date(2026, 10, 2, 12, 0))).toBe('12:00 pm');
    expect(formatClock(new Date(2026, 10, 2, 15, 7))).toBe('3:07 pm');
  });

  it('puts the day first', () => {
    expect(formatWhen(local(2026, 11, 2, 9, 41), NOW)).toBe('Today, 9:41 am');
    expect(formatWhen(local(2026, 10, 28, 16, 2), NOW)).toBe('Wednesday 28 October, 4:02 pm');
  });
});

describe('insertPhoto / appendPage', () => {
  const a = photo('a', 300);
  const b = photo('b', 200);
  const c = photo('c', 100);

  it('puts a new photo in sortTime order', () => {
    expect(insertPhoto([a, c], b).map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(insertPhoto([b, c], a).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });

  it('does not duplicate a photo already there', () => {
    expect(insertPhoto([a, b], b)).toHaveLength(2);
  });

  it('breaks ties newest id first', () => {
    expect(insertPhoto([photo('a', 5)], photo('b', 5)).map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('appends only photos not already loaded', () => {
    expect(appendPage([a, b], [b, c]).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});
