import type { TaskList } from '@/tasks/types';

import { fixTaskDetails, fixTaskTitle, suggestList } from '../fixTask';
import type { EquipmentWithLog } from '../types';
import { formatLogTime } from '../time';

const item = (over: Partial<EquipmentWithLog> = {}): EquipmentWithLog => ({
  id: 'e1',
  type: 'VEHICLE',
  name: 'KMA56',
  description: '',
  status: 'OUT_OF_SERVICE',
  statusChangedAt: 1_700_000_000,
  lastCheckedAt: null,
  photos: [],
  photoAssetIds: [],
  notes: [],
  noteIds: [],
  documents: [],
  documentIds: [],
  locationId: 'hornsby',
  version: 1,
  createdBy: null,
  updatedBy: null,
  createdAt: 1_690_000_000,
  updatedAt: 1_690_000_000,
  log: [
    {
      id: 'l1',
      kind: 'STATUS_CHANGE',
      previousStatus: 'IN_SERVICE',
      status: 'OUT_OF_SERVICE',
      comment: 'Flat rear tyre',
      createdAt: 1_700_000_000,
      createdBy: 'sam.lee@example.com',
    },
  ],
  ...over,
});

const list = (id: string, name: string): TaskList => ({ id, name, locationId: 'hornsby' });

describe('fixTaskTitle', () => {
  it('names the equipment and what needs doing', () => {
    expect(fixTaskTitle(item())).toBe('Get KMA56 back in service');
    expect(fixTaskTitle(item({ status: 'HAS_ISSUE' }))).toBe('Fix issue with KMA56');
  });

  it('stays within the title limit', () => {
    expect(fixTaskTitle(item({ name: 'x'.repeat(200) }))).toHaveLength(200);
  });
});

describe('fixTaskDetails', () => {
  it('says what happened, when, who by and why', () => {
    expect(fixTaskDetails(item())).toBe(
      `KMA56 (vehicle) was marked out of service on ${formatLogTime(1_700_000_000)} by sam.lee@example.com.\n\nReason: Flat rear tyre`,
    );
  });

  it('leaves out a blank reason', () => {
    const [entry] = item().log;
    expect(fixTaskDetails(item({ log: [{ ...entry, comment: '', createdBy: null }] }))).toBe(
      `KMA56 (vehicle) was marked out of service on ${formatLogTime(1_700_000_000)}.`,
    );
  });
});

describe('suggestList', () => {
  it('prefers a list named for the type, then a general one', () => {
    const lists = [list('a', 'Shed'), list('b', 'Maintenance'), list('c', ' vehicles ')];
    expect(suggestList(lists, 'VEHICLE')?.id).toBe('c');
    expect(suggestList(lists, 'RADIO')?.id).toBe('b');
    expect(suggestList([list('d', 'Boxes')], 'BOX')?.id).toBe('d');
    expect(suggestList([list('a', 'Shed')], 'RADIO')).toBeNull();
  });
});
