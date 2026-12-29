import { MAX_LINKS } from '@tally/core/meetings';

import type { Asset } from '@/uploads/types';

import {
  changedLinks,
  emptyLinkIds,
  linkCount,
  linkState,
  nameFor,
  textForRows,
  eventRow,
  reservationRow,
  shortName,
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
  calendarEvents: [],
  reservations: [],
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
    expect(shownRows(state).map((r) => `${r.kind}:${r.id}`)).toEqual(['task:t1', 'note:n1', 'photo:a1']);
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

describe('linkCount', () => {
  it('counts everything on an item', () => {
    expect(linkCount(emptyLinkIds())).toBe(0);
    expect(linkCount({ ...emptyLinkIds(), taskIds: ['t'], photoAssetIds: ['a', 'b'], reservationIds: ['r'] })).toBe(4);
  });
});

describe('events and reservations', () => {
  const at = (day: number, hour: number) => Math.floor(new Date(2026, 11, day, hour).getTime() / 1000);
  const now = new Date(2026, 11, 14, 9);
  const event = (id: string, day: number) => ({
    startTime: at(day, 19),
    endTime: at(day, 21),
    startDate: null,
    endDate: null,
    event: { id, title: `Training ${id}` },
  });
  const reservation = {
    id: 'r',
    startTime: at(15, 8),
    endTime: at(15, 12),
    reservedFor: 'Bob Brown',
    equipment: [{ name: 'KMA45' }, { name: 'Trailer' }],
  };

  it('come first, soonest first', () => {
    const state = linkState({
      ...base,
      calendarEventIds: ['late', 'soon'],
      calendarEvents: [event('late', 20), event('soon', 14)],
      reservationIds: ['r'],
      reservations: [reservation],
      taskIds: ['t'],
      tasks: [{ id: 't', title: 'Roster', open: true, dueDate: null, assignees: [] }],
    });
    expect(shownRows(state).map((r) => r.id)).toEqual(['soon', 'r', 'late', 't']);
  });

  it('say when they are', () => {
    expect(eventRow(event('a', 14), now).short).toMatch(/^Today 7/);
    const allDay = {
      ...event('b', 14),
      startTime: null,
      endTime: null,
      startDate: '2026-12-19',
      endDate: '2026-12-20',
    };
    expect(eventRow(allDay, now).detail).toMatch(/19 Dec – .*20 Dec/);
    expect(reservationRow(reservation, now)).toMatchObject({ title: 'KMA45, Trailer' });
    expect(reservationRow(reservation, now).detail).toMatch(/for Bob Brown$/);
  });
});

describe('names', () => {
  it('names an item after the one thing on it, or the kinds of thing', () => {
    expect(nameFor([noteRow({ id: 'n', title: 'SOP' })])).toBe('SOP');
    expect(nameFor([photoRow(asset('a')), photoRow(asset('b'))])).toBe('Photos');
    expect(nameFor([photoRow(asset('a')), noteRow({ id: 'n', title: 'SOP' })])).toBe('Notes and photos');
  });

  it('keeps what looks like Markdown in a name as it is', () => {
    const named = (title: string) => textForRows([noteRow({ id: 'n', title })]);
    expect(named('Radio channels')).toBe('Radio channels');
    expect(named('*Draft* roster')).toBe('\\*Draft\\* roster');
    expect(named('# 4 pump')).toBe('\\# 4 pump');
  });

  it('shortens members’ names, and leaves free text', () => {
    expect(shortName({ kind: 'MEMBER', name: 'Bob van Brown' })).toBe('Bob B.');
    expect(shortName({ kind: 'MEMBER', name: 'Bob' })).toBe('Bob');
    expect(shortName({ kind: 'TEXT', name: 'Council engineer' })).toBe('Council engineer');
  });
});
