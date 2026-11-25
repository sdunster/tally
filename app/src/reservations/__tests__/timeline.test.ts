import {
  assignLanes,
  barGeometry,
  buildTimelineRows,
  dayPosition,
  DAYS_BEFORE,
  inRange,
  timelineRange,
  TOTAL_DAYS,
} from '../timeline';
import type { Reservation } from '../types';

const NOW = new Date(2026, 9, 24, 10, 30); // Sat 24 Oct 2026
const local = (y: number, m: number, d: number, h = 0, min = 0) =>
  Math.floor(new Date(y, m, d, h, min).getTime() / 1000);
const range = timelineRange(NOW);

function res(id: string, start: number, end: number, equipment: { id: string; name: string }[]): Reservation {
  return {
    id,
    locationId: 'l',
    startTime: start,
    endTime: end,
    equipmentIds: equipment.map((e) => e.id),
    equipment: equipment.map((e) => ({ ...e, type: 'vehicle', status: 'inService' as never })),
    reservedFor: 'Someone',
    reservedForMemberIds: [],
    reservedForParties: [{ kind: 'TEXT', id: null, name: 'Someone' }],
    reservedForViewer: false,
    description: '',
    version: 1,
    createdBy: null,
    updatedBy: null,
    createdAt: 0,
    updatedAt: 0,
  };
}

describe('timelineRange', () => {
  it('runs from 4 weeks before today to 12 weeks after, in local days', () => {
    expect(range.dayStarts).toHaveLength(TOTAL_DAYS + 1);
    expect(range.startTime).toBe(local(2026, 9, 24 - 28));
    expect(range.endTime).toBe(local(2026, 9, 24 + 84));
    expect(range.dayStarts[range.todayIndex]).toBe(local(2026, 9, 24));
    expect(range.todayIndex).toBe(DAYS_BEFORE);
  });
});

describe('dayPosition', () => {
  it('counts days from the start, with the time of day as the fraction', () => {
    expect(dayPosition(local(2026, 9, 24), range)).toBe(28);
    expect(dayPosition(local(2026, 9, 24, 12), range)).toBeCloseTo(28.5, 5);
    expect(dayPosition(local(2026, 9, 25, 6), range)).toBeCloseTo(29.25, 5);
  });
  it('clamps to the range', () => {
    expect(dayPosition(range.startTime - 1000, range)).toBe(0);
    expect(dayPosition(range.endTime + 1000, range)).toBe(TOTAL_DAYS);
  });
});

describe('barGeometry', () => {
  it('sizes by time within the day columns', () => {
    const g = barGeometry({ startTime: local(2026, 9, 24, 6), endTime: local(2026, 9, 24, 18) }, range, 100, 10);
    expect(g.x).toBeCloseTo(2800 + 25, 5);
    expect(g.width).toBeCloseTo(50, 5);
  });
  it('clamps to the range', () => {
    const g = barGeometry({ startTime: range.startTime - 86400, endTime: range.startTime + 86400 }, range, 100, 10);
    expect(g).toEqual({ x: 0, width: 100 });
    const end = barGeometry({ startTime: range.endTime - 86400, endTime: range.endTime + 86400 * 5 }, range, 100, 10);
    expect(end.x).toBe(TOTAL_DAYS * 100 - 100);
    expect(end.width).toBe(100);
  });
  it('keeps short bookings a tappable width, inside the range at the end', () => {
    const short = { startTime: local(2026, 9, 24, 9), endTime: local(2026, 9, 24, 9, 5) };
    expect(barGeometry(short, range, 100, 24).width).toBe(24);
    const last = { startTime: range.endTime - 60, endTime: range.endTime + 3600 };
    const g = barGeometry(last, range, 100, 24);
    expect(g.x + g.width).toBeLessThanOrEqual(TOTAL_DAYS * 100);
  });
});

describe('inRange', () => {
  it('needs an overlap, not just touching', () => {
    expect(inRange({ startTime: range.startTime - 100, endTime: range.startTime }, range)).toBe(false);
    expect(inRange({ startTime: range.startTime - 100, endTime: range.startTime + 1 }, range)).toBe(true);
    expect(inRange({ startTime: range.endTime, endTime: range.endTime + 100 }, range)).toBe(false);
    expect(inRange({ startTime: range.endTime - 1, endTime: range.endTime + 100 }, range)).toBe(true);
  });
});

describe('assignLanes', () => {
  it('stacks overlapping bars and reuses a lane once it is free', () => {
    const { items, laneCount } = assignLanes([
      { id: 'a', x: 0, width: 100 },
      { id: 'b', x: 50, width: 100 },
      { id: 'c', x: 60, width: 10 },
      { id: 'd', x: 120, width: 20 },
    ]);
    const lane = Object.fromEntries(items.map((i) => [i.id, i.lane]));
    expect(lane).toEqual({ a: 0, b: 1, c: 2, d: 0 });
    expect(laneCount).toBe(3);
  });
  it('keeps a gap between bars sharing a lane', () => {
    const { items } = assignLanes([
      { id: 'a', x: 0, width: 100 },
      { id: 'b', x: 101, width: 10 },
    ]);
    expect(items.map((i) => i.lane)).toEqual([0, 1]);
  });
  it('handles none', () => {
    expect(assignLanes([])).toEqual({ items: [], laneCount: 0 });
  });
});

describe('buildTimelineRows', () => {
  const van = { id: 'e1', name: 'Van' };
  const boat = { id: 'e2', name: 'Boat' };
  it('shows only equipment with a reservation in range, by name, and puts a multi-equipment booking in each row', () => {
    const rows = buildTimelineRows(
      [
        res('a', local(2026, 9, 25, 9), local(2026, 9, 25, 17), [van, boat]),
        res('old', local(2026, 5, 1), local(2026, 5, 2), [{ id: 'e3', name: 'Old' }]),
        res('far', range.endTime + 86400, range.endTime + 2 * 86400, [{ id: 'e4', name: 'Far' }]),
        res('gone', local(2026, 9, 25, 9), local(2026, 9, 25, 17), []),
      ],
      range,
      100,
      20,
    );
    expect(rows.map((r) => r.name)).toEqual(['Boat', 'Van']);
    expect(rows.every((r) => r.bars.length === 1 && r.bars[0].reservation.id === 'a')).toBe(true);
  });
  it('stacks overlapping reservations in a row', () => {
    const rows = buildTimelineRows(
      [
        res('a', local(2026, 9, 25, 9), local(2026, 9, 25, 17), [van]),
        res('b', local(2026, 9, 25, 12), local(2026, 9, 26, 12), [van]),
        res('c', local(2026, 9, 28, 9), local(2026, 9, 28, 17), [van]),
      ],
      range,
      100,
      20,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].laneCount).toBe(2);
    expect(Object.fromEntries(rows[0].bars.map((b) => [b.reservation.id, b.lane]))).toEqual({ a: 0, b: 1, c: 0 });
  });
  it('returns nothing when nothing is in range', () => {
    expect(buildTimelineRows([], range, 100, 20)).toEqual([]);
  });
});
