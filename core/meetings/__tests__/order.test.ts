import { placedAfter, placedBefore, sameOrder } from '..';

const ids = ['a', 'b', 'c'];

it('puts an ID after another, or first', () => {
  expect(placedAfter(ids, 'c', 'a')).toEqual(['a', 'c', 'b']);
  expect(placedAfter(ids, 'a', 'c')).toEqual(['b', 'c', 'a']);
  expect(placedAfter(ids, 'c', null)).toEqual(['c', 'a', 'b']);
  expect(placedAfter(ids, 'new', 'a')).toEqual(['a', 'new', 'b', 'c']);
});

it('puts an ID before another', () => {
  expect(placedBefore(ids, 'a', 'c')).toEqual(['b', 'a', 'c']);
  expect(placedBefore(ids, 'c', 'a')).toEqual(['c', 'a', 'b']);
});

it('changes nothing beside itself, and goes last beside one that has gone', () => {
  for (const placed of [placedAfter, placedBefore]) {
    expect(placed(ids, 'b', 'b')).toEqual(ids);
    expect(placed(ids, 'a', 'gone')).toEqual(['b', 'c', 'a']);
  }
});

it('compares orders', () => {
  expect(sameOrder(['a', 'b'], ['a', 'b'])).toBe(true);
  expect(sameOrder(['a', 'b'], ['b', 'a'])).toBe(false);
  expect(sameOrder(['a'], ['a', 'b'])).toBe(false);
});
