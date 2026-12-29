import { MAX_LINKS } from '@tally/core/meetings';

import type { Photo } from '@/photos/types';

import { buildRows, onAgendaKeys, sectionHint, toggleRow, type SheetSection } from '../addItems';
import { emptyLinkIds, rowKey, type LinkKind, type LinkRow } from '../links';
import type { PickOption } from '../pickers';

const row = (kind: LinkKind, id: string, title = id): LinkRow => ({ kind, id, title, detail: null, asset: null });
const room = () => MAX_LINKS;

describe('onAgendaKeys', () => {
  it('collects what any topic links, by kind', () => {
    const keys = onAgendaKeys([
      { ...emptyLinkIds(), taskIds: ['t1'], photoAssetIds: ['a1'] },
      { ...emptyLinkIds(), taskIds: ['t2'], noteIds: ['n1'] },
    ]);
    expect(keys.has(rowKey('task', 't1'))).toBe(true);
    expect(keys.has(rowKey('task', 't2'))).toBe(true);
    expect(keys.has(rowKey('photo', 'a1'))).toBe(true);
    expect(keys.has(rowKey('note', 'n1'))).toBe(true);
    expect(keys.has(rowKey('equipment', 't1'))).toBe(false);
    expect(onAgendaKeys([]).size).toBe(0);
  });
});

describe('toggleRow', () => {
  it('ticks across kinds and unticks', () => {
    let sel = toggleRow([], row('task', 't1'), room);
    sel = toggleRow(sel, row('photo', 'a1'), room);
    expect(sel.map((r) => r.id)).toEqual(['t1', 'a1']);
    expect(toggleRow(sel, row('task', 't1'), room).map((r) => r.id)).toEqual(['a1']);
  });

  it('refuses an eleventh of a kind but not another kind, and always allows unticking', () => {
    let sel: LinkRow[] = [];
    for (let i = 0; i < 12; i++) sel = toggleRow(sel, row('task', `t${i}`), room);
    expect(sel).toHaveLength(MAX_LINKS);
    expect(toggleRow(sel, row('equipment', 'e1'), room)).toHaveLength(MAX_LINKS + 1);
    expect(toggleRow(sel, row('task', 't0'), room)).toHaveLength(MAX_LINKS - 1);
  });

  it('uses the room a topic has left per kind', () => {
    const remaining = (kind: LinkKind) => (kind === 'note' ? 1 : MAX_LINKS);
    let sel = toggleRow([], row('note', 'n1'), remaining);
    sel = toggleRow(sel, row('note', 'n2'), remaining);
    expect(sel.map((r) => r.id)).toEqual(['n1']);
    expect(toggleRow([], row('note', 'n1'), () => 0)).toEqual([]);
  });
});

describe('sectionHint', () => {
  it('stays quiet until something is chosen or the limit is reached', () => {
    expect(sectionHint('task', 0, 10)).toBeNull();
    expect(sectionHint('task', 3, 10)).toBe('3 chosen');
    expect(sectionHint('task', 10, 10)).toBe('10 chosen. An item can hold at most 10 tasks.');
    expect(sectionHint('role', 0, 0)).toBe('An item can hold at most 10 on-call roles.');
  });
});

describe('buildRows', () => {
  const option = (id: string, title: string, detail: string | null = null): PickOption => ({
    id,
    title,
    detail,
    row: row('task', id, title),
  });
  const photo = (id: string) => ({ id, asset: { id: `a-${id}` } }) as unknown as Photo;
  const section = (kind: LinkKind, extra: Partial<SheetSection> = {}): SheetSection => ({
    kind,
    status: 'ready',
    options: [],
    photos: [],
    hasMore: false,
    ...extra,
  });
  const sections = [
    section('task', { options: [option('t1', 'Book service'), option('t2', 'Test generator', 'Bob')] }),
    section('equipment'),
    section('role', { status: 'loading' }),
    section('note', { options: [option('n1', 'Service SOP')] }),
    section('photo', { photos: [photo('1'), photo('2'), photo('3'), photo('4')], hasMore: true }),
  ];

  it('lists each section with its count, loading and empty text, and photos in rows', () => {
    const rows = buildRows(sections, '', 3);
    expect(rows.map((r) => r.key)).toEqual([
      'h:task',
      'o:task:t1',
      'o:task:t2',
      'h:equipment',
      's:equipment',
      'h:role',
      's:role',
      'h:note',
      'o:note:n1',
      'h:photo',
      'p:1',
      'p:4',
      'more:photo',
    ]);
    expect(rows[0]).toMatchObject({ type: 'header', title: 'Tasks', count: 2 });
    expect(rows[5]).toMatchObject({ type: 'header', title: 'On-call roles', count: null });
  });

  it('searches all sections at once, dropping the ones with no match and the photos', () => {
    const rows = buildRows(sections, 'service', 3);
    expect(rows.map((r) => r.key)).toEqual(['h:task', 'o:task:t1', 'h:note', 'o:note:n1']);
    expect(buildRows(sections, 'bob', 3).map((r) => r.key)).toEqual(['h:task', 'o:task:t2']);
    expect(buildRows(sections, 'zzz', 3)).toEqual([]);
  });

  it('shows a section that failed to load', () => {
    const rows = buildRows([section('task', { status: 'error', error: 'Offline' })], '', 3);
    expect(rows[1]).toMatchObject({ type: 'status', text: 'Offline', error: true });
  });
});
