import { docRows, gapAt, placed, type Draft } from '../rows';

const draft = (key: string, after: string | null): Draft => ({
  key,
  after,
  text: 'x',
  owner: null,
  rows: [],
  status: 'writing',
  error: null,
  retry: false,
});
const items = [{ id: 'a' }, { id: 'b' }];
const keys = (drafts: Draft[], became: Record<string, string> = {}) =>
  docRows(items, drafts, (k) => became[k] ?? null).map((r) => r.key);

describe('docRows', () => {
  it('puts a draft after the item it follows, or last', () => {
    expect(keys([draft('draft:1', 'a')])).toEqual(['a', 'draft:1', 'b']);
    expect(keys([draft('draft:1', null)])).toEqual(['a', 'b', 'draft:1']);
    expect(keys([draft('draft:1', 'deleted')])).toEqual(['a', 'b', 'draft:1']);
  });

  it('keeps items written one after another in that order', () => {
    expect(keys([draft('draft:1', 'a'), draft('draft:2', 'draft:1')])).toEqual(['a', 'draft:1', 'draft:2', 'b']);
  });

  it('drops a draft once its item is listed, and what followed it follows the item', () => {
    const drafts = [draft('draft:1', null), draft('draft:2', 'draft:1')];
    expect(keys(drafts, { 'draft:1': 'a' })).toEqual(['a', 'draft:2', 'b']);
    // Added, but not in the list yet.
    expect(keys([draft('draft:1', null)], { 'draft:1': 'new' })).toEqual(['a', 'b', 'draft:1']);
  });
});

describe('placed', () => {
  it('moves an ID after another, or first', () => {
    expect(placed(['a', 'b', 'c'], 'c', 'a')).toEqual(['a', 'c', 'b']);
    expect(placed(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a']);
    expect(placed(['a', 'b', 'c'], 'c', null)).toEqual(['c', 'a', 'b']);
    expect(placed(['a', 'b', 'c'], 'b', 'b')).toEqual(['a', 'b', 'c']);
    expect(placed(['a', 'b', 'c'], 'a', 'gone')).toEqual(['b', 'c', 'a']);
  });
});

describe('gapAt', () => {
  it('finds the gap by the middle of each row', () => {
    const boxes = [
      { y: 0, height: 40 },
      { y: 40, height: 100 },
    ];
    expect([0, 19, 21, 80, 95, 500].map((y) => gapAt(boxes, y))).toEqual([0, 0, 1, 1, 2, 2]);
  });
});
