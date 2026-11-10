import { act, renderHook } from '@testing-library/react-native';

import { useLinkedNotes } from '../useLinkedNotes';

const note = (id: string) => ({ id, title: `Note ${id}` });

describe('useLinkedNotes', () => {
  it('starts empty and unchanged', async () => {
    const { result } = await renderHook(() => useLinkedNotes());
    expect(result.current.notes).toEqual([]);
    expect(result.current.noteIds).toEqual([]);
    expect(result.current.changed).toBe(false);
    expect(result.current.remaining).toBe(10);
  });

  it('loads an item’s links, then tracks adding and removing against them', async () => {
    const { result } = await renderHook(() => useLinkedNotes());
    await act(async () => result.current.reset(['a', 'gone', 'b'], [note('a'), note('b')]));
    expect(result.current.notes.map((n) => n.id)).toEqual(['a', 'b']);
    expect(result.current.noteIds).toEqual(['a', 'gone', 'b']);
    expect(result.current.changed).toBe(false);

    await act(async () => result.current.add([note('c')]));
    expect(result.current.noteIds).toEqual(['a', 'gone', 'b', 'c']);
    expect(result.current.changed).toBe(true);

    await act(async () => result.current.remove('c'));
    expect(result.current.changed).toBe(false);

    await act(async () => result.current.remove('a'));
    expect(result.current.noteIds).toEqual(['gone', 'b']);
    expect(result.current.changed).toBe(true);
  });

  it('stops at ten and ignores a note linked already', async () => {
    const { result } = await renderHook(() => useLinkedNotes());
    const ids = Array.from({ length: 9 }, (_, i) => `n${i}`);
    await act(async () => result.current.reset(ids, ids.map(note)));
    await act(async () => result.current.add([note('n0'), note('x'), note('y')]));
    expect(result.current.noteIds).toEqual([...ids, 'x']);
    expect(result.current.remaining).toBe(0);
  });

  it('hides a note found deleted on refresh but still saves its ID', async () => {
    const { result } = await renderHook(() => useLinkedNotes());
    await act(async () => result.current.reset(['a', 'b'], [note('a'), note('b')]));
    await act(async () => result.current.refresh([{ id: 'a', title: 'Renamed' }]));
    expect(result.current.notes).toEqual([{ id: 'a', title: 'Renamed' }]);
    expect(result.current.noteIds).toEqual(['a', 'b']);
    expect(result.current.changed).toBe(false);
  });
});
