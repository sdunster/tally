import { buildItems, cellSize, columnsFor, exactCellSize, GRID_GAP } from '../layout';
import { groupByDay } from '../time';
import { local, photo } from '../testing/fixtures';

describe('columnsFor', () => {
  it('is 3 on phones and more on wide windows', () => {
    expect(columnsFor(390)).toBe(3);
    expect(columnsFor(599)).toBe(3);
    expect(columnsFor(768)).toBe(4);
    expect(columnsFor(1024)).toBe(6);
  });
});

describe('cellSize', () => {
  it('fits the columns and gaps in the width', () => {
    const size = cellSize(390, 3);
    expect(size * 3 + GRID_GAP * 2).toBeLessThanOrEqual(390);
    expect(size * 3 + GRID_GAP * 2).toBeGreaterThan(386);
  });
});

describe('exactCellSize', () => {
  it('fills the width exactly, so there is no gap at either edge', () => {
    expect(exactCellSize(390, 3) * 3 + GRID_GAP * 2).toBeCloseTo(390);
    expect(exactCellSize(1024, 6) * 6 + GRID_GAP * 5).toBeCloseTo(1024);
  });
});

describe('buildItems', () => {
  it('lists each day’s heading and its photos in rows', () => {
    const now = new Date(2026, 10, 2, 15);
    const days = groupByDay(
      [
        photo('a', local(2026, 11, 2, 14)),
        photo('b', local(2026, 11, 2, 13)),
        photo('c', local(2026, 11, 2, 12)),
        photo('d', local(2026, 11, 2, 11)),
        photo('e', local(2026, 11, 1, 11)),
      ],
      now,
    );
    const items = buildItems(days, 3);
    expect(items.map((i) => (i.type === 'heading' ? i.title : i.photos.map((p) => p.id).join('')))).toEqual([
      'Today',
      'abc',
      'd',
      'Yesterday',
      'e',
    ]);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });
});
