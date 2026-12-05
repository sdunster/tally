import type { Asset } from '@/uploads/types';

import {
  changedLinks,
  emptyLinkIds,
  linkCount,
  linkState,
  linkSummary,
  MAX_LINKS,
  photoRow,
  remainingFor,
  shownRows,
  taskRow,
  titleFromItem,
  withoutRow,
  withRows,
  noteRow,
} from '../links';
import { MAX_TITLE } from '../logic';

const asset = (id: string) => ({ id, ready: true }) as Asset;

const base = {
  ...emptyLinkIds(),
  tasks: [],
  equipment: [],
  onCallRoles: [],
  photos: [],
  notes: [],
  documents: [],
};

describe('titleFromItem', () => {
  it('uses the item’s name on one line', () => {
    expect(titleFromItem('task', '  Book KMA56\n service ')).toBe('Book KMA56 service');
    expect(titleFromItem('equipment', 'KMA56')).toBe('KMA56');
    expect(titleFromItem('role', 'Duty Officer')).toBe('Duty Officer');
    expect(titleFromItem('note', 'Flood boat SOP')).toBe('Flood boat SOP');
  });

  it('calls a photo "Photo"', () => {
    expect(titleFromItem('photo')).toBe('Photo');
    expect(titleFromItem('photo', 'ignored')).toBe('Photo');
  });

  it('falls back to the kind when the item has no name, and is never too long', () => {
    expect(titleFromItem('note', '   ')).toBe('Note');
    expect(titleFromItem('role', null)).toBe('On-call role');
    expect(titleFromItem('task', 'x'.repeat(500))).toHaveLength(MAX_TITLE);
  });
});

describe('rows', () => {
  it('describes a task by who has it and when it is due', () => {
    const task = {
      id: 't',
      title: 'Book service',
      open: true,
      dueDate: '2026-11-21',
      assignees: [{ kind: 'MEMBER' as const, id: 'b', name: 'Bob Brown' }],
    };
    expect(taskRow(task, '2026-11-07').detail).toMatch(/^Bob Brown · due .*21 Nov/);
    expect(taskRow({ ...task, assignees: [], dueDate: null }).detail).toBeNull();
    expect(taskRow({ ...task, open: false }).detail).toBe('Bob Brown · done');
  });
});

describe('link edits', () => {
  const item = {
    ...base,
    taskIds: ['t1', 'gone'],
    noteIds: ['n1'],
    photoAssetIds: ['a1'],
    tasks: [{ id: 't1', title: 'Book service', open: true, dueDate: null, assignees: [] }],
    notes: [{ id: 'n1', title: 'SOP' }],
    photos: [asset('a1')],
  };

  it('shows what still exists, grouped by kind, and keeps IDs of what was deleted', () => {
    const state = linkState(item);
    expect(shownRows(state).map((r) => `${r.kind}:${r.id}`)).toEqual(['task:t1', 'photo:a1', 'note:n1']);
    expect(state.ids.taskIds).toEqual(['t1', 'gone']);
  });

  it('counts deleted links towards the limit', () => {
    expect(remainingFor(linkState(item), 'task')).toBe(MAX_LINKS - 2);
  });

  it('adds each item once and stops at the limit', () => {
    let state = linkState(base);
    state = withRows(state, [noteRow({ id: 'n1', title: 'A' }), noteRow({ id: 'n1', title: 'A' })]);
    expect(state.ids.noteIds).toEqual(['n1']);
    state = withRows(
      state,
      Array.from({ length: 15 }, (_, i) => noteRow({ id: `x${i}`, title: `X${i}` })),
    );
    expect(state.ids.noteIds).toHaveLength(MAX_LINKS);
    expect(remainingFor(state, 'note')).toBe(0);
    expect(remainingFor(state, 'task')).toBe(MAX_LINKS);
  });

  it('removes a link', () => {
    const state = withoutRow(linkState(item), 'note', 'n1');
    expect(state.ids.noteIds).toEqual([]);
    expect(shownRows(state).map((r) => r.id)).toEqual(['t1', 'a1']);
  });

  it('sends only the lists that changed, so untouched ones keep their deleted items', () => {
    const saved = emptyLinkIds();
    const state = linkState({ ...base, noteIds: ['n1'], notes: [{ id: 'n1', title: 'SOP' }] });
    expect(changedLinks(state, { ...saved, noteIds: ['n1'] })).toEqual({});
    expect(changedLinks(withoutRow(state, 'note', 'n1'), { ...saved, noteIds: ['n1'] })).toEqual({ noteIds: [] });
    expect(changedLinks(withRows(state, [photoRow(asset('a2'))]), { ...saved, noteIds: ['n1'] })).toEqual({
      photoAssetIds: ['a2'],
    });
  });

  it('notices a reordered list', () => {
    const state = linkState({ ...base, noteIds: ['b', 'a'] });
    expect(changedLinks(state, { ...emptyLinkIds(), noteIds: ['a', 'b'] })).toEqual({ noteIds: ['b', 'a'] });
  });
});

describe('linkSummary', () => {
  it('lists what a topic links, or nothing', () => {
    expect(linkSummary(emptyLinkIds())).toBeNull();
    expect(linkCount(emptyLinkIds())).toBe(0);
    const links = { ...emptyLinkIds(), taskIds: ['t'], photoAssetIds: ['a', 'b'], equipmentIds: ['e'] };
    expect(linkSummary(links)).toBe('1 task · 1 equipment · 2 photos');
    expect(linkCount(links)).toBe(4);
    expect(linkSummary({ ...emptyLinkIds(), onCallRoleIds: ['r', 's'], noteIds: ['n'] })).toBe(
      '2 on-call roles · 1 note',
    );
  });
});
