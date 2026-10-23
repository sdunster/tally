import { addDays, dateToDay, dayToDate, formatDay, formatRecurrence, todaySydney } from '../dates';

describe('todaySydney', () => {
  it('is the Sydney calendar day, whatever the device time zone', () => {
    // 14:30 UTC on 1 March is already 2 March in Sydney (UTC+11 in summer).
    expect(todaySydney(new Date('2026-03-01T14:30:00Z'))).toBe('2026-03-02');
  });
});

describe('addDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });
});

describe('dayToDate / dateToDay', () => {
  it('round-trips a day', () => {
    expect(dateToDay(dayToDate('2026-11-03'))).toBe('2026-11-03');
  });
});

describe('formatDay', () => {
  const today = '2026-11-03';

  it('names the days either side of today', () => {
    expect(formatDay('2026-11-03', today)).toBe('Today');
    expect(formatDay('2026-11-04', today)).toBe('Tomorrow');
    expect(formatDay('2026-11-02', today)).toBe('Yesterday');
  });

  it('includes the year only when it is not this one', () => {
    expect(formatDay('2026-11-10', today)).not.toMatch(/2026/);
    expect(formatDay('2027-01-10', today)).toMatch(/2027/);
  });
});

describe('formatRecurrence', () => {
  it.each([
    [{ every: 1, unit: 'DAYS' as const }, 'Every day'],
    [{ every: 2, unit: 'WEEKS' as const }, 'Every 2 weeks'],
  ])('%o is "%s"', (recurrence, expected) => {
    expect(formatRecurrence(recurrence)).toBe(expected);
  });
});
