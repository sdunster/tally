import {
  clashes,
  clashesWithin,
  dayTitle,
  defaultRange,
  formatRange,
  formatUntil,
  groupByDay,
  overlaps,
  rangeProblem,
  underWay,
} from '../time';

// Local times, so the tests pass in any time zone.
const at = (day: number, hour: number, minute = 0) => Math.floor(new Date(2026, 9, day, hour, minute).getTime() / 1000);
const NOW = new Date(2026, 9, 24, 10, 30); // Sat 24 Oct 2026, 10:30 am

const booking = (id: string, start: number, end: number, equipmentIds: string[]) => ({
  id,
  startTime: start,
  endTime: end,
  equipmentIds,
});

describe('overlaps and clashes', () => {
  it('needs shared time, not just touching ends', () => {
    expect(overlaps({ startTime: 1, endTime: 5 }, { startTime: 4, endTime: 8 })).toBe(true);
    expect(overlaps({ startTime: 1, endTime: 5 }, { startTime: 2, endTime: 3 })).toBe(true);
    expect(overlaps({ startTime: 1, endTime: 5 }, { startTime: 5, endTime: 8 })).toBe(false);
  });

  it('needs shared equipment, and never clashes with itself', () => {
    const a = booking('a', 1, 5, ['truck', 'trailer']);
    expect(clashes(a, booking('b', 4, 8, ['trailer']))).toBe(true);
    expect(clashes(a, booking('b', 4, 8, ['boat']))).toBe(false);
    expect(clashes(a, a)).toBe(false);
  });

  it('finds every clash in a list, both ways round', () => {
    const a = booking('a', 1, 5, ['truck']);
    const b = booking('b', 4, 8, ['truck', 'boat']);
    const c = booking('c', 6, 9, ['boat']);
    const d = booking('d', 1, 9, ['radio']);
    const found = clashesWithin([a, b, c, d]);
    expect(found.get('a')?.map((r) => r.id)).toEqual(['b']);
    expect(found.get('b')?.map((r) => r.id)).toEqual(['a', 'c']);
    expect(found.get('c')?.map((r) => r.id)).toEqual(['b']);
    expect(found.has('d')).toBe(false);
  });
});

describe('formatting', () => {
  it('names nearby days', () => {
    expect(dayTitle(at(24, 18), NOW)).toBe('Today');
    expect(dayTitle(at(25, 1), NOW)).toBe('Tomorrow');
    expect(dayTitle(at(27, 9), NOW)).toBe('Tue 27 Oct');
    expect(dayTitle(Math.floor(new Date(2027, 0, 5, 9).getTime() / 1000), NOW)).toBe('Tue 5 Jan 2027');
  });

  it('shows a one-day range as times, and a longer one with both days', () => {
    expect(formatRange({ startTime: at(25, 9), endTime: at(25, 17) }, NOW)).toBe('9:00 am – 5:00 pm');
    expect(formatRange({ startTime: at(25, 9), endTime: at(25, 17) }, NOW, true)).toBe('Sun 25 Oct, 9:00 am – 5:00 pm');
    expect(formatRange({ startTime: at(25, 18), endTime: at(26, 2, 30) }, NOW)).toBe(
      'Sun 25 Oct 6:00 pm – Mon 26 Oct 2:30 am',
    );
  });

  it('says when one under way ends', () => {
    expect(formatUntil(at(24, 17), NOW)).toBe('Until 5:00 pm');
    expect(formatUntil(at(25, 0, 15), NOW)).toBe('Until Sun 25 Oct 12:15 am');
  });
});

describe('groupByDay', () => {
  it('sorts by start and puts ones under way under today', () => {
    const running = { id: 'running', startTime: at(23, 9), endTime: at(24, 12) };
    const tonight = { id: 'tonight', startTime: at(24, 19), endTime: at(24, 22) };
    const later = { id: 'later', startTime: at(27, 9), endTime: at(27, 12) };
    const tomorrow = { id: 'tomorrow', startTime: at(25, 8), endTime: at(25, 9) };
    const sections = groupByDay([later, tonight, tomorrow, running], NOW);
    expect(sections.map((s) => [s.title, s.data.map((r) => r.id)])).toEqual([
      ['Today', ['running', 'tonight']],
      ['Tomorrow', ['tomorrow']],
      ['Tue 27 Oct', ['later']],
    ]);
    expect(underWay(running, NOW)).toBe(true);
    expect(underWay(tonight, NOW)).toBe(false);
  });
});

describe('new and changed ranges', () => {
  it('starts a new reservation on the next hour, for two hours', () => {
    expect(defaultRange(NOW)).toEqual({ startTime: at(24, 11), endTime: at(24, 13) });
  });

  it('checks the order, length and end', () => {
    expect(rangeProblem({ startTime: at(25, 9), endTime: at(25, 9) }, NOW)).toMatch(/after the start/);
    expect(rangeProblem({ startTime: at(24, 8), endTime: at(24, 9) }, NOW)).toMatch(/future/);
    // An unchanged range that has passed can still be saved.
    expect(rangeProblem({ startTime: at(24, 8), endTime: at(24, 9) }, NOW, false)).toBeNull();
    // One already under way is fine.
    expect(rangeProblem({ startTime: at(24, 8), endTime: at(24, 12) }, NOW)).toBeNull();
    expect(rangeProblem({ startTime: at(25, 9), endTime: at(25, 9) + 367 * 86400 }, NOW)).toMatch(/year/);
  });
});
