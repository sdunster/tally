import type { Equipment } from '@/equipment/types';
import type { Note } from '@/notes/types';
import type { OnCallRole } from '@/oncall/types';
import type { Task } from '@/tasks/types';

import { equipmentOptions, matchingOptions, noteOptions, roleOptions, taskOptions } from '../pickers';

const task = (id: string, title: string, extra: Partial<Task> = {}) =>
  ({ id, title, open: true, dueDate: null, assignees: [], ...extra }) as Task;

describe('taskOptions', () => {
  it('lists open tasks, soonest due first and undated last', () => {
    const options = taskOptions([
      task('c', 'Undated'),
      task('b', 'Later', { dueDate: '2026-12-01' }),
      task('a', 'Sooner', { dueDate: '2026-11-10' }),
      task('d', 'Done', { open: false, dueDate: '2026-11-01' }),
    ]);
    expect(options.map((o) => o.id)).toEqual(['a', 'b', 'c']);
    expect(options[0].row).toMatchObject({ kind: 'task', id: 'a', title: 'Sooner' });
  });
});

describe('equipmentOptions and roleOptions', () => {
  it('sort by name and carry a row to link', () => {
    const equipment = equipmentOptions([
      { id: 'e2', name: 'Zodiac', status: 'IN_SERVICE' },
      { id: 'e1', name: 'KMA56', status: 'HAS_ISSUE' },
    ] as Equipment[]);
    expect(equipment.map((o) => o.title)).toEqual(['KMA56', 'Zodiac']);
    expect(equipment[0].detail).toBe('Has an issue');
    expect(equipment[0].status).toBe('HAS_ISSUE');
    expect(equipment[0].row.kind).toBe('equipment');

    const roles = roleOptions([
      { id: 'r2', name: 'Storm TL', primary: null },
      { id: 'r1', name: 'Duty Officer', primary: { id: 'p', firstName: 'Alice', lastName: 'Anderson' } },
    ] as OnCallRole[]);
    expect(roles.map((o) => o.detail)).toEqual(['Alice Anderson', 'Nobody on call']);
    expect(roles[0].row).toMatchObject({ kind: 'role', id: 'r1' });
  });
});

describe('matchingOptions', () => {
  const options = roleOptions([
    { id: 'r1', name: 'Duty Officer', primary: { id: 'p', firstName: 'Alice', lastName: 'Anderson' } },
    { id: 'r2', name: 'Storm TL', primary: null },
  ] as OnCallRole[]);

  it('matches the title or detail, ignoring case', () => {
    expect(matchingOptions(options, 'duty')).toHaveLength(1);
    expect(matchingOptions(options, 'ALICE')).toHaveLength(1);
    expect(matchingOptions(options, 'nobody')[0].id).toBe('r2');
    expect(matchingOptions(options, '  ')).toHaveLength(2);
  });
});

describe('noteOptions', () => {
  it('sorts by title and shows the folder', () => {
    const options = noteOptions([
      { id: 'n2', title: 'Zones', folder: null },
      { id: 'n1', title: 'Ammo', folder: { id: 'f', name: 'SOPs' } },
    ] as Note[]);
    expect(options.map((o) => [o.id, o.detail])).toEqual([
      ['n1', 'SOPs'],
      ['n2', null],
    ]);
    expect(options[0].row).toMatchObject({ kind: 'note', id: 'n1', title: 'Ammo' });
  });
});
