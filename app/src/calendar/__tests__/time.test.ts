import { NO_CALENDAR_COLOR, RESERVATIONS_COLOR } from '../colors';
import {
  byDay,
  dayTitle,
  dayWindow,
  defaultTimes,
  effectiveSelection,
  eventProblem,
  isVisible,
  itemDays,
  monthGrid,
  monthTitle,
  repeatText,
  RESERVATIONS,
  timeOnDay,
  toggleSelection,
  toItems,
  type CalendarItem,
} from '../time';
import type { Calendar, CalendarEvent, CalendarOccurrence, CalendarReservation, EventInput } from '../types';

// Local times, so the tests pass in any time zone.
const at = (day: number, hour: number, minute = 0) => Math.floor(new Date(2026, 9, day, hour, minute).getTime() / 1000);
const NOW = new Date(2026, 9, 24, 10, 30); // Sat 24 Oct 2026, 10:30 am
const TODAY = '2026-10-24';

const calendars: Calendar[] = [
  { id: 'training', name: 'Training', color: 'BLUE' },
  { id: 'community', name: 'Community', color: 'GREEN' },
];

const event = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'e1',
  locationId: 'unit',
  title: 'Training night',
  description: '',
  allDay: false,
  startTime: null,
  endTime: null,
  startDate: null,
  endDate: null,
  repeat: null,
  repeatUntil: null,
  calendarId: null,
  notes: [],
  noteIds: [],
  documents: [],
  documentIds: [],
  version: 1,
  createdBy: null,
  updatedBy: null,
  ...over,
});

const timed = (e: CalendarEvent, startTime: number, endTime: number): CalendarOccurrence => ({
  startTime,
  endTime,
  startDate: null,
  endDate: null,
  event: e,
});

const allDay = (e: CalendarEvent, startDate: string, endDate: string): CalendarOccurrence => ({
  startTime: null,
  endTime: null,
  startDate,
  endDate,
  event: e,
});

const reservation: CalendarReservation = {
  id: 'r1',
  startTime: at(24, 13),
  endTime: at(24, 15),
  reservedFor: 'Sam Lee',
  reservedForParties: [{ kind: 'MEMBER', id: 'sam', name: 'Sam' }],
  reservedForViewer: false,
  equipment: [{ id: 'v1', name: 'KMA56' }],
};

function items(): CalendarItem[] {
  const weekly = event({ id: 'weekly', calendarId: 'training', repeat: 'WEEKLY' });
  const loose = event({ id: 'loose', title: 'Hall booked' });
  const open = event({ id: 'open', title: 'Open day', calendarId: 'community', allDay: true });
  return toItems(
    [
      timed(weekly, at(22, 19, 30), at(22, 21, 30)),
      timed(weekly, at(29, 19, 30), at(29, 21, 30)),
      timed(loose, at(24, 9), at(24, 10)),
      allDay(open, '2026-10-24', '2026-10-25'),
    ],
    [reservation],
    calendars,
  );
}

describe('toItems', () => {
  it('colours events by calendar, and reservations and loose events by their own colour', () => {
    const [first, , loose, open, booked] = items();
    expect(first.color).toBe('#1C7ED6');
    expect(first.key).toBe(`weekly@${at(22, 19, 30)}`);
    expect(loose.color).toBe(NO_CALENDAR_COLOR);
    expect(open.color).toBe('#2F9E44');
    expect(open.allDay).toBe(true);
    expect(booked).toMatchObject({ kind: 'reservation', id: 'r1', color: RESERVATIONS_COLOR });
    expect(booked.title).toBe('KMA56 · Sam Lee');
  });

  it('says it is yours when it is', () => {
    const [mine] = toItems(
      [],
      [{ ...reservation, reservedForParties: [{ kind: 'MEMBER', id: 'me', name: 'Me' }], reservedForViewer: true }],
      [],
    );
    expect(mine.title).toBe('KMA56 · you');
  });

  it('names everyone when it is for you and others', () => {
    const [ours] = toItems(
      [],
      [
        {
          ...reservation,
          reservedFor: 'Alex Morgan, Sam Lee',
          reservedForParties: [
            { kind: 'MEMBER', id: 'me', name: 'Me' },
            { kind: 'MEMBER', id: 'sam', name: 'Sam' },
          ],
          reservedForViewer: true,
        },
      ],
      [],
    );
    expect(ours.title).toBe('KMA56 · Alex Morgan, Sam Lee');
  });
});

describe('picking calendars', () => {
  const titlesFor = (selection: string[]) =>
    items()
      .filter((i) => isVisible(i, selection))
      .map((i) => i.title);

  it('shows everything, reservations too, when nothing is picked', () => {
    expect(titlesFor([])).toEqual(['Training night', 'Training night', 'Hall booked', 'Open day', 'KMA56 · Sam Lee']);
  });

  it('shows only the picked calendars, and never events in none', () => {
    expect(titlesFor(['training'])).toEqual(['Training night', 'Training night']);
    expect(titlesFor(['training', 'community'])).toEqual(['Training night', 'Training night', 'Open day']);
  });

  it('shows reservations only when Reservations is picked', () => {
    expect(titlesFor([RESERVATIONS])).toEqual(['KMA56 · Sam Lee']);
    expect(titlesFor([RESERVATIONS, 'community'])).toEqual(['Open day', 'KMA56 · Sam Lee']);
  });

  it('forgets calendars that have been deleted', () => {
    expect(effectiveSelection(['gone', 'training', RESERVATIONS], calendars)).toEqual(['training', RESERVATIONS]);
    expect(effectiveSelection(['gone'], calendars)).toEqual([]);
  });

  it('toggles one at a time', () => {
    expect(toggleSelection([], 'a')).toEqual(['a']);
    expect(toggleSelection(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('days', () => {
  it('puts an item on every local day it touches', () => {
    const [, , loose, open] = items();
    expect(itemDays(loose)).toEqual(['2026-10-24']);
    expect(itemDays(open)).toEqual(['2026-10-24', '2026-10-25']);
    const overnight = { ...loose, startTime: at(24, 22), endTime: at(26, 2) };
    expect(itemDays(overnight)).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
    // Ending at midnight isn't on the next day.
    expect(itemDays({ ...loose, startTime: at(24, 22), endTime: at(25, 0) })).toEqual(['2026-10-24']);
  });

  it('lists each day all day first, then by start', () => {
    const days = byDay(items());
    expect(days.get('2026-10-24')?.map((i) => i.title)).toEqual(['Open day', 'Hall booked', 'KMA56 · Sam Lee']);
    expect(days.get('2026-10-25')?.map((i) => i.title)).toEqual(['Open day']);
    expect(days.get('2026-10-29')?.map((i) => i.title)).toEqual(['Training night']);
    expect(days.get('2026-10-23')).toBeUndefined();
  });

  it('says when on each day', () => {
    const [first, , loose, open] = items();
    expect(timeOnDay(first, '2026-10-22')).toBe('7:30 pm – 9:30 pm');
    expect(timeOnDay(open, '2026-10-25')).toBe('All day');
    const overnight = { ...loose, startTime: at(24, 22), endTime: at(26, 2) };
    expect(timeOnDay(overnight, '2026-10-24')).toBe('From 10:00 pm');
    expect(timeOnDay(overnight, '2026-10-25')).toBe('All day');
    expect(timeOnDay(overnight, '2026-10-26')).toBe('Until 2:00 am');
  });
});

describe('the month grid', () => {
  it('runs Monday to Sunday, filling in from the months either side', () => {
    const weeks = monthGrid(2026, 9); // October 2026 starts on a Thursday.
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([
      '2026-09-28',
      '2026-09-29',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-04',
    ]);
    expect(weeks[4][6]).toBe('2026-11-01');
    // February 2027 starts on a Monday and is exactly four weeks.
    expect(monthGrid(2027, 1)).toHaveLength(4);
    expect(monthTitle(2026, 9)).toBe('October 2026');
  });

  it('reads a window from the first day’s midnight to the end of the last', () => {
    expect(dayWindow('2026-10-22', '2026-10-24')).toEqual({ from: at(22, 0), to: at(25, 0) });
  });
});

describe('formatting', () => {
  it('names days', () => {
    expect(dayTitle(TODAY, TODAY)).toBe('Today');
    expect(dayTitle('2026-10-25', TODAY)).toBe('Tomorrow');
    expect(dayTitle('2026-10-27', TODAY)).toBe('Tue 27 Oct');
    expect(dayTitle('2027-01-05', TODAY)).toBe('Tue 5 Jan 2027');
  });

  it('describes repeats', () => {
    expect(repeatText('WEEKLY', null, TODAY)).toBe('Repeats weekly');
    expect(repeatText('DAILY', '2026-11-03', TODAY)).toBe('Repeats daily until Tue 3 Nov');
  });
});

describe('defaultTimes', () => {
  it('starts at the next whole hour today, otherwise 9 am, for an hour', () => {
    expect(defaultTimes(TODAY, NOW)).toEqual({ startTime: at(24, 11), endTime: at(24, 12) });
    expect(defaultTimes('2026-10-30', NOW)).toEqual({ startTime: at(30, 9), endTime: at(30, 10) });
  });
});

describe('eventProblem', () => {
  const base: EventInput = {
    title: 'Training',
    description: '',
    calendarId: null,
    repeat: null,
    repeatUntil: null,
    allDay: false,
    startTime: at(24, 19),
    endTime: at(24, 21),
  };

  it('accepts a good event', () => {
    expect(eventProblem(base)).toBeNull();
    expect(eventProblem({ ...base, allDay: true, startDate: TODAY, endDate: TODAY })).toBeNull();
  });

  it('needs a title and an end after the start', () => {
    expect(eventProblem({ ...base, title: '  ' })).toMatch(/title/);
    expect(eventProblem({ ...base, endTime: base.startTime })).toMatch(/after the start/);
    expect(eventProblem({ ...base, allDay: true, startDate: TODAY, endDate: '2026-10-23' })).toMatch(/before/);
  });

  it('keeps a repeating event within one repeat', () => {
    expect(eventProblem({ ...base, repeat: 'DAILY', endTime: at(25, 20) })).toMatch(/daily/);
    expect(
      eventProblem({ ...base, repeat: 'WEEKLY', allDay: true, startDate: TODAY, endDate: '2026-10-30' }),
    ).toBeNull();
    expect(eventProblem({ ...base, repeat: 'WEEKLY', allDay: true, startDate: TODAY, endDate: '2026-10-31' })).toMatch(
      /week/,
    );
  });

  it('can’t stop repeating before it starts', () => {
    expect(eventProblem({ ...base, repeat: 'WEEKLY', repeatUntil: '2026-10-23' })).toMatch(/stop repeating/);
    expect(eventProblem({ ...base, repeat: 'WEEKLY', repeatUntil: TODAY })).toBeNull();
    // Only a repeating event has an end date to check.
    expect(eventProblem({ ...base, repeatUntil: '2026-10-23' })).toBeNull();
  });
});
