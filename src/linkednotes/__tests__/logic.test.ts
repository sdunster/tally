import {
  addableNotes,
  fromLinked,
  linksChanged,
  matchingNotes,
  MAX_LINKED_NOTES,
  noteIdsOf,
  remainingSlots,
  shownLinks,
  withAdded,
  withoutLink,
  withTitles,
} from '../logic';

const note = (id: string, title = `Note ${id}`) => ({ id, title });
const many = (n: number) => Array.from({ length: n }, (_, i) => note(`n${i}`));

describe('linked notes', () => {
  it('starts from the item’s IDs, titled from its notes, in the IDs’ order', () => {
    const items = fromLinked(['b', 'a'], [note('a'), note('b')]);
    expect(items).toEqual([
      { id: 'b', title: 'Note b' },
      { id: 'a', title: 'Note a' },
    ]);
    expect(shownLinks(items).map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('keeps the ID of a note deleted since, without showing it', () => {
    const items = fromLinked(['a', 'gone', 'b'], [note('a'), note('b')]);
    expect(shownLinks(items).map((n) => n.id)).toEqual(['a', 'b']);
    expect(noteIdsOf(items)).toEqual(['a', 'gone', 'b']);
    // Removing another link keeps it too, in place.
    expect(noteIdsOf(withoutLink(items, 'a'))).toEqual(['gone', 'b']);
  });

  it('counts a deleted note towards the limit, as SESLogin does', () => {
    const items = fromLinked(['gone', ...many(8).map((n) => n.id)], many(8));
    expect(remainingSlots(items)).toBe(1);
  });

  it('adds notes at the end, in order', () => {
    const items = withAdded(fromLinked(['a'], [note('a')]), [note('c'), note('b')]);
    expect(noteIdsOf(items)).toEqual(['a', 'c', 'b']);
  });

  it('links a note only once', () => {
    const items = fromLinked(['a'], [note('a')]);
    expect(addableNotes(items, [note('a'), note('b'), note('b')]).map((n) => n.id)).toEqual(['b']);
    expect(withAdded(items, [note('a')])).toBe(items);
  });

  it('never links more than ten', () => {
    const ten = fromLinked(
      many(MAX_LINKED_NOTES).map((n) => n.id),
      many(MAX_LINKED_NOTES),
    );
    expect(remainingSlots(ten)).toBe(0);
    expect(addableNotes(ten, [note('new')])).toEqual([]);
    const eight = fromLinked(
      many(8).map((n) => n.id),
      many(8),
    );
    expect(addableNotes(eight, [note('x'), note('y'), note('z')]).map((n) => n.id)).toEqual(['x', 'y']);
  });

  it('unlinks a note without touching the others’ order', () => {
    const items = fromLinked(['a', 'b', 'c'], [note('a'), note('b'), note('c')]);
    expect(noteIdsOf(withoutLink(items, 'b'))).toEqual(['a', 'c']);
  });

  describe('refreshing titles', () => {
    it('takes new titles', () => {
      const items = fromLinked(['a'], [note('a', 'Old')]);
      expect(withTitles(items, [note('a', 'New')])).toEqual([{ id: 'a', title: 'New' }]);
    });

    it('hides a note that has been deleted, keeping its ID', () => {
      const items = fromLinked(['a', 'b'], [note('a'), note('b')]);
      const next = withTitles(items, [note('b')]);
      expect(shownLinks(next).map((n) => n.id)).toEqual(['b']);
      expect(noteIdsOf(next)).toEqual(['a', 'b']);
    });

    it('returns the same list when nothing changed', () => {
      const items = fromLinked(['a'], [note('a')]);
      expect(withTitles(items, [note('a'), note('other')])).toBe(items);
    });
  });

  describe('whether to send noteIds', () => {
    it('leaves them out when nothing changed, deleted notes included', () => {
      const items = fromLinked(['a', 'gone'], [note('a')]);
      expect(linksChanged(items, ['a', 'gone'])).toBe(false);
      // Refreshing titles is not a change.
      expect(linksChanged(withTitles(items, [note('a', 'Renamed')]), ['a', 'gone'])).toBe(false);
    });

    it('sends them after adding, removing or reordering', () => {
      const items = fromLinked(['a', 'b'], [note('a'), note('b')]);
      expect(linksChanged(withAdded(items, [note('c')]), ['a', 'b'])).toBe(true);
      expect(linksChanged(withoutLink(items, 'a'), ['a', 'b'])).toBe(true);
      expect(linksChanged(fromLinked(['b', 'a'], []), ['a', 'b'])).toBe(true);
    });

    it('sends the IDs of a new item’s links, deleted ones of an edited item kept', () => {
      expect(linksChanged(withAdded([], [note('a')]), [])).toBe(true);
      const edited = withAdded(fromLinked(['gone'], []), [note('a')]);
      expect(noteIdsOf(edited)).toEqual(['gone', 'a']);
    });

    it('sends [] after unlinking everything, which clears the links', () => {
      const items = withoutLink(fromLinked(['a'], [note('a')]), 'a');
      expect(linksChanged(items, ['a'])).toBe(true);
      expect(noteIdsOf(items)).toEqual([]);
    });
  });

  it('searches the picker by title, ignoring case and surrounding spaces', () => {
    const notes = [note('1', 'Radio channels'), note('2', 'Shed alarm code')];
    expect(matchingNotes(notes, ' RADIO ').map((n) => n.id)).toEqual(['1']);
    expect(matchingNotes(notes, '')).toBe(notes);
    expect(matchingNotes(notes, 'zzz')).toEqual([]);
  });
});
