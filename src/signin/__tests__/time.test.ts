import { light } from '@/theme/colors';

import { formatClock, formatDuration, formatElapsed, isOverTwelveHours, signInColor, timeProblem } from '../time';

const HOUR = 3600;

describe('formatClock', () => {
  it('pads hours, minutes and seconds', () => {
    expect(formatClock(3725)).toBe('01:02:05');
  });

  it('never goes negative', () => {
    expect(formatClock(-5)).toBe('00:00:00');
  });

  it('switches to days, hours and minutes at 24 hours', () => {
    expect(formatClock(24 * HOUR - 1)).toBe('23:59:59');
    expect(formatClock(24 * HOUR)).toBe('1d 00h 00m');
    expect(formatClock(93725)).toBe('1d 02h 02m');
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [45 * 60, '45 min'],
    [2 * HOUR, '2 h'],
    [12300, '3 h 25 min'],
  ])('%i seconds is "%s"', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('formatElapsed', () => {
  it.each([
    [2700, '45m'],
    [11100, '3h 05m'],
    [93600, '1d 2h'],
  ])('%i seconds is "%s"', (seconds, expected) => {
    expect(formatElapsed(seconds)).toBe(expected);
  });
});

describe('signInColor', () => {
  it('is the palette green for a normal turnout', () => {
    expect(signInColor(4 * HOUR, light, false)).toBe(light.success);
  });

  it('warms up past six hours', () => {
    expect(signInColor(7 * HOUR, light, false)).toBe('#ffcc11');
    expect(signInColor(9 * HOUR, light, false)).toBe('#ff8000');
    expect(signInColor(11 * HOUR, light, false)).toBe('#ee4000');
  });

  it('uses the palette red in dark mode past twelve hours', () => {
    expect(signInColor(13 * HOUR, light, false)).toBe('#880000');
    expect(signInColor(13 * HOUR, light, true)).toBe(light.danger);
  });
});

describe('timeProblem', () => {
  const now = 1_000_000;

  it('accepts an end after the start and not in the future', () => {
    expect(timeProblem(now - HOUR, now, now)).toBeNull();
  });

  it('rejects an end at or before the start', () => {
    expect(timeProblem(now, now, now)).toBe('order');
  });

  it('rejects an end in the future', () => {
    expect(timeProblem(now - HOUR, now + 60, now)).toBe('future');
  });
});

describe('isOverTwelveHours', () => {
  it('is true only past twelve hours', () => {
    expect(isOverTwelveHours(0, 12 * HOUR)).toBe(false);
    expect(isOverTwelveHours(0, 12 * HOUR + 1)).toBe(true);
  });
});
