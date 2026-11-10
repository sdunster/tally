import {
  formatAccuracy,
  formatAgo,
  formatHeading,
  formatInterval,
  formatRemaining,
  formatSpeed,
  initials,
  isLate,
} from '../format';

describe('formatAgo', () => {
  it('rounds to minutes, then hours', () => {
    expect(formatAgo(1000, 1010)).toBe('just now');
    expect(formatAgo(1000, 1000 + 3 * 60)).toBe('3 min ago');
    expect(formatAgo(1000, 1000 + 60 * 60)).toBe('1 h ago');
    expect(formatAgo(1000, 1000 + 65 * 60)).toBe('1 h 5 min ago');
  });

  it('treats a time in the future as now', () => {
    expect(formatAgo(2000, 1000)).toBe('just now');
  });
});

describe('formatRemaining', () => {
  it('counts down to the end', () => {
    expect(formatRemaining(1000 + 14 * 60, 1000)).toBe('14 min left');
    expect(formatRemaining(1030, 1000)).toBe('under a minute left');
    expect(formatRemaining(1000 + 75 * 60, 1000)).toBe('1 h 15 min left');
    expect(formatRemaining(1000, 1000)).toBe('ended');
  });
});

describe('formatAccuracy', () => {
  it('shows metres, then kilometres', () => {
    expect(formatAccuracy(8.4)).toBe('±8 m');
    expect(formatAccuracy(1250)).toBe('±1.3 km');
    expect(formatAccuracy(null)).toBeNull();
  });
});

describe('formatInterval', () => {
  it('names the interval', () => {
    expect(formatInterval(60)).toBe('every minute');
    expect(formatInterval(300)).toBe('every 5 minutes');
    expect(formatInterval(90)).toBe('every 90 seconds');
  });
});

describe('formatSpeed and formatHeading', () => {
  it('only describe movement', () => {
    expect(formatSpeed(11)).toBe('40 km/h');
    expect(formatSpeed(0.2)).toBeNull();
    expect(formatSpeed(null)).toBeNull();
    expect(formatHeading(10)).toBe('N');
    expect(formatHeading(100)).toBe('E');
    expect(formatHeading(350)).toBe('N');
    expect(formatHeading(-1)).toBeNull();
  });
});

describe('isLate', () => {
  it('allows the interval plus some slack', () => {
    expect(isLate(1000, 60, 1080)).toBe(false);
    expect(isLate(1000, 60, 1100)).toBe(true);
  });
});

describe('initials', () => {
  it('uses up to two words of a name, or the first letter of an email', () => {
    expect(initials('Sam Lee')).toBe('SL');
    expect(initials('Mary Anne Smith')).toBe('MA');
    expect(initials('alex.morgan@example.com')).toBe('A');
  });
});
