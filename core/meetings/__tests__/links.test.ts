import { addLinks, LINK_FIELDS, roomFor, type LinkLists } from '..';

const links = (over: Partial<LinkLists> = {}): LinkLists => ({
  ...(Object.fromEntries(LINK_FIELDS.map((f) => [f, []])) as unknown as LinkLists),
  ...over,
});
const ids = (n: number, prefix = 'x') => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

describe('addLinks', () => {
  it('gives only the lists that change, each ID once', () => {
    const has = links({ taskIds: ['a'], photoAssetIds: ['p'] });
    expect(addLinks(has, { taskIds: ['a', 'b', 'b'], photoAssetIds: ['p'] })).toEqual({ taskIds: ['a', 'b'] });
    expect(addLinks(has, {})).toEqual({});
  });

  it('counts notes and documents together, including those being added', () => {
    const has = links({ noteIds: ids(4), documentIds: ids(4) });
    expect(roomFor(has, 'noteIds')).toBe(2);
    expect(roomFor(has, 'taskIds')).toBe(10);
    expect(addLinks(has, { noteIds: ['n'], documentIds: ['d'] })).toMatchObject({ noteIds: [...ids(4), 'n'] });
    expect(() => addLinks(has, { noteIds: ['n', 'm'], documentIds: ['d'] })).toThrow('at most 10 notes and documents');
  });

  it('refuses more than there is room for, but not what is there already', () => {
    const full = links({ taskIds: ids(10) });
    expect(() => addLinks(full, { taskIds: ['new'] })).toThrow('An item can hold at most 10 tasks.');
    expect(addLinks(full, { taskIds: ['x3'] })).toEqual({});
  });
});
