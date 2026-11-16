import {
  answeredCount,
  countPart,
  formatFullDay,
  groupPart,
  isBlank,
  myAnswer,
  parseTarget,
  summarise,
  upcomingDays,
  withMyAnswer,
} from '../logic';
import type { AvailabilityEntry, AvailabilityMember } from '../types';

const MEMBERS: AvailabilityMember[] = [
  { personId: 'p1', name: 'Alex Morgan' },
  { personId: 'p2', name: 'Sam Smith' },
  { personId: 'p3', name: 'Priya Nair' },
  { personId: 'p4', name: 'Jo Lee' },
];

function entry(personId: string, date: string, rest: Partial<AvailabilityEntry> = {}): AvailabilityEntry {
  return {
    personId,
    name: MEMBERS.find((m) => m.personId === personId)?.name ?? personId,
    isMine: personId === 'p1',
    date,
    day: null,
    night: null,
    note: '',
    updatedAt: 1,
    ...rest,
  };
}

const ENTRIES = [
  entry('p1', '2026-11-16', { day: 'AVAILABLE', night: 'UNAVAILABLE', note: 'after 2pm' }),
  entry('p2', '2026-11-16', { day: 'AVAILABLE', night: 'IF_NEEDED' }),
  entry('p3', '2026-11-16', { day: 'UNAVAILABLE' }),
  entry('p2', '2026-11-17', { day: 'IF_NEEDED' }),
];

describe('upcomingDays', () => {
  it('lists days from today across a month end', () => {
    expect(upcomingDays('2026-11-29', 3)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01']);
    expect(upcomingDays('2026-11-16')).toHaveLength(14);
  });
});

describe('formatFullDay', () => {
  it('names the weekday, with the year only when it differs', () => {
    expect(formatFullDay('2026-11-16', '2026-11-16')).toMatch(/^Mon,? 16 Nov$/);
    expect(formatFullDay('2027-01-02', '2026-12-28')).toMatch(/^Sat,? 2 Jan 2027$/);
  });
});

describe('myAnswer', () => {
  it('is your entry for the date, or nothing', () => {
    expect(myAnswer(ENTRIES, '2026-11-16')).toEqual({ day: 'AVAILABLE', night: 'UNAVAILABLE', note: 'after 2pm' });
    expect(myAnswer(ENTRIES, '2026-11-17')).toEqual({ day: null, night: null, note: '' });
    expect(isBlank(myAnswer(ENTRIES, '2026-11-17'))).toBe(true);
  });
});

describe('withMyAnswer', () => {
  const me = { personId: 'me', name: 'You' };

  it('replaces your entry, keeping who it says you are', () => {
    const next = withMyAnswer(ENTRIES, '2026-11-16', { day: 'IF_NEEDED', night: null, note: '' }, me, 9);
    expect(next).toHaveLength(4);
    expect(next.find((e) => e.isMine)).toEqual(entry('p1', '2026-11-16', { day: 'IF_NEEDED', updatedAt: 9 }));
  });

  it('adds an entry on a date you hadn’t answered', () => {
    const next = withMyAnswer(ENTRIES, '2026-11-17', { day: null, night: 'AVAILABLE', note: '' }, me, 9);
    expect(next.filter((e) => e.date === '2026-11-17')).toHaveLength(2);
    expect(myAnswer(next, '2026-11-17').night).toBe('AVAILABLE');
    expect(next.find((e) => e.isMine && e.date === '2026-11-17')?.personId).toBe('me');
  });

  it('takes your entry out when nothing is left in it', () => {
    const next = withMyAnswer(ENTRIES, '2026-11-16', { day: null, night: null, note: '' }, me, 9);
    expect(next).toHaveLength(3);
    expect(next.some((e) => e.isMine)).toBe(false);
  });

  it('leaves other people and other dates alone', () => {
    const next = withMyAnswer(ENTRIES, '2026-11-18', { day: 'AVAILABLE', night: null, note: '' }, me, 9);
    expect(next.slice(0, 4)).toEqual(ENTRIES);
  });
});

describe('countPart and summarise', () => {
  it('counts each answer for part of a date', () => {
    expect(countPart(ENTRIES, '2026-11-16', 'day')).toEqual({ AVAILABLE: 2, IF_NEEDED: 0, UNAVAILABLE: 1 });
    expect(countPart(ENTRIES, '2026-11-16', 'night')).toEqual({ AVAILABLE: 0, IF_NEEDED: 1, UNAVAILABLE: 1 });
    expect(countPart(ENTRIES, '2026-11-18', 'day')).toEqual({ AVAILABLE: 0, IF_NEEDED: 0, UNAVAILABLE: 0 });
  });

  it('says who the unit can call on', () => {
    expect(summarise({ AVAILABLE: 4, IF_NEEDED: 1, UNAVAILABLE: 2 })).toBe('4 available, 1 if needed');
    expect(summarise({ AVAILABLE: 0, IF_NEEDED: 2, UNAVAILABLE: 0 })).toBe('2 if needed');
    expect(summarise({ AVAILABLE: 0, IF_NEEDED: 0, UNAVAILABLE: 3 })).toBe('None available');
    expect(summarise({ AVAILABLE: 0, IF_NEEDED: 0, UNAVAILABLE: 0 })).toBeNull();
  });
});

describe('groupPart', () => {
  it('puts every member in one group, by name', () => {
    const groups = groupPart(MEMBERS, ENTRIES, '2026-11-16', 'day');
    expect(groups.AVAILABLE.map((r) => r.name)).toEqual(['Alex Morgan', 'Sam Smith']);
    expect(groups.IF_NEEDED).toEqual([]);
    expect(groups.UNAVAILABLE.map((r) => r.name)).toEqual(['Priya Nair']);
    expect(groups.noAnswer.map((r) => r.name)).toEqual(['Jo Lee']);
    expect(groups.AVAILABLE[0]).toEqual({ personId: 'p1', name: 'Alex Morgan', note: 'after 2pm', isMine: true });
  });

  it('counts a member who answered only the other part as not answered', () => {
    const groups = groupPart(MEMBERS, ENTRIES, '2026-11-16', 'night');
    expect(groups.noAnswer.map((r) => r.name)).toEqual(['Jo Lee', 'Priya Nair']);
  });

  it('keeps the note of someone who left only a note', () => {
    const entries = [entry('p4', '2026-11-16', { note: 'back Tuesday' })];
    expect(groupPart(MEMBERS, entries, '2026-11-16', 'day').noAnswer.find((r) => r.personId === 'p4')?.note).toBe(
      'back Tuesday',
    );
  });
});

describe('answeredCount', () => {
  it('counts members who answered either part, not notes alone', () => {
    expect(answeredCount(ENTRIES, '2026-11-16')).toBe(3);
    expect(answeredCount([...ENTRIES, entry('p4', '2026-11-16', { note: 'maybe' })], '2026-11-16')).toBe(3);
    expect(answeredCount(ENTRIES, '2026-11-18')).toBe(0);
  });
});

describe('parseTarget', () => {
  it('splits a notification target into its unit and date', () => {
    expect(parseTarget('abc123:2026-11-21')).toEqual({ locationId: 'abc123', date: '2026-11-21' });
    expect(parseTarget('a:b:2026-11-21')).toEqual({ locationId: 'a:b', date: '2026-11-21' });
  });

  it('refuses anything else', () => {
    expect(parseTarget('abc123')).toBeNull();
    expect(parseTarget(':2026-11-21')).toBeNull();
    expect(parseTarget('abc123:21 Nov')).toBeNull();
  });
});
