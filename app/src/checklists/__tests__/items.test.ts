import { addItems, draftItems, itemCount, itemTexts, MAX_ITEM, MAX_ITEMS, moveItem, splitItems } from '../items';

const texts = (items: { text: string }[]) => items.map((i) => i.text);

describe('checklist items', () => {
  it('splits pasted lines into items, without their bullets, numbers and tick boxes', () => {
    expect(splitItems('Tyres\n\n  Lights \r\nFuel')).toEqual(['Tyres', 'Lights', 'Fuel']);
    expect(splitItems('- Tyres\n* Lights\n• Fuel\n1. Oil\n2) Water\n- [ ] Radio\n[x] Keys')).toEqual([
      'Tyres',
      'Lights',
      'Fuel',
      'Oil',
      'Water',
      'Radio',
      'Keys',
    ]);
    expect(splitItems('  \n')).toEqual([]);
  });

  it('keeps an item that only looks like it starts with a bullet', () => {
    expect(splitItems('-5 degrees or colder?')).toEqual(['-5 degrees or colder?']);
    expect(splitItems('4WD engaged')).toEqual(['4WD engaged']);
  });

  it('cuts an item that is too long', () => {
    expect(splitItems('x'.repeat(MAX_ITEM + 5))[0]).toHaveLength(MAX_ITEM);
  });

  it('adds to the end, up to the limit', () => {
    const items = addItems(draftItems(['Tyres']), 'Lights\nFuel');
    expect(texts(items)).toEqual(['Tyres', 'Lights', 'Fuel']);
    expect(new Set(items.map((i) => i.key)).size).toBe(3);
    const full = draftItems(Array.from({ length: MAX_ITEMS - 1 }, (_, i) => `Item ${i}`));
    expect(addItems(full, 'One\nTwo')).toHaveLength(MAX_ITEMS);
  });

  it('moves an item up or down, and not off either end', () => {
    const items = draftItems(['a', 'b', 'c']);
    expect(texts(moveItem(items, 0, 1))).toEqual(['b', 'a', 'c']);
    expect(texts(moveItem(items, 2, -1))).toEqual(['a', 'c', 'b']);
    expect(moveItem(items, 0, -1)).toBe(items);
    expect(moveItem(items, 2, 1)).toBe(items);
  });

  it('saves trimmed items and drops blank ones', () => {
    expect(itemTexts(draftItems([' Tyres ', '  ', 'Lights']))).toEqual(['Tyres', 'Lights']);
  });

  it('counts items', () => {
    expect(itemCount(1)).toBe('1 item');
    expect(itemCount(12)).toBe('12 items');
  });
});
