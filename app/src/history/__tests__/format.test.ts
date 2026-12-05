import { createHistoryApi } from '../api';
import { formatValue, groupByDay, isLongText, recordPhrase, shownValue, viaPhrase } from '../format';
import type { ChangeEvent } from '../types';

const names = new Map<string, string | null>([
  ['p1', 'Sam Lee'],
  ['L1', 'Vehicles'],
]);

const event = (over: Partial<ChangeEvent> = {}): ChangeEvent => ({
  id: 'e1',
  at: 1_764_000_000,
  entityType: 'task',
  action: 'updated',
  label: 'Restock first aid box',
  changes: [],
  comment: null,
  actorName: 'Sam Lee',
  isSystem: false,
  via: null,
  people: [],
  references: [],
  ...over,
});

describe('recordPhrase', () => {
  it('names what an update changed, without repeating the record', () => {
    const changes = ['due_date', 'title'].map((field) => ({ field, before: null, after: null }));
    expect(recordPhrase(event({ changes }))).toBe('changed the due date and title');
  });

  it('reads a location as one field, and summarises a large edit', () => {
    const at = (fields: string[]) => fields.map((field) => ({ field, before: null, after: null }));
    expect(recordPhrase(event({ entityType: 'map_pin', changes: at(['latitude', 'longitude']) }))).toBe(
      'changed the location',
    );
    expect(recordPhrase(event({ changes: at(['a', 'b', 'c', 'd']) }))).toBe('changed 4 things');
  });

  it('has words for the named actions', () => {
    expect(recordPhrase(event({ action: 'created' }))).toBe('added the task');
    expect(recordPhrase(event({ action: 'completed' }))).toBe('completed the task');
    expect(recordPhrase(event({ action: 'started', entityType: 'meeting' }))).toBe('started the meeting');
    expect(recordPhrase(event({ action: 'checked', entityType: 'equipment' }))).toBe('checked it');
    expect(
      recordPhrase(
        event({
          action: 'status_changed',
          entityType: 'equipment',
          changes: [{ field: 'status', before: '"in_service"', after: '"has_issue"' }],
        }),
      ),
    ).toBe('marked it has an issue');
  });
});

describe('formatValue', () => {
  it('names people and records, and says when they are gone', () => {
    expect(formatValue('assignee_ids', '["p1","p9"]', names)).toBe('Sam Lee, a former member');
    expect(formatValue('list_id', '"L1"', names)).toBe('Vehicles');
    expect(formatValue('folder_id', '"F9"', names)).toBe('one since deleted');
    expect(formatValue('primary_contact_id', '"c1"', names)).toBe('a contact');
  });

  it('formats counts, dates, flags, blanks and hidden values', () => {
    expect(formatValue('photo_asset_ids', '["a","b"]', names)).toBe('2 photos');
    expect(formatValue('due_date', '"2026-11-14"', names)).toMatch(/14 Nov 2026/);
    expect(formatValue('phone_can_sms', 'true', names)).toBe('Yes');
    expect(formatValue('description', null, names)).toBe('—');
    expect(formatValue('secret', '"[redacted]"', names)).toBe('(hidden)');
    expect(formatValue('asset_id', '"a1"', names)).toBe('a PDF');
    expect(formatValue('byte_size', '2480000', names)).toBe('2.4 MB');
    expect(formatValue('kind', '"pdf"', names)).toBe('PDF');
    expect(formatValue('document_ids', '["d1"]', names)).toBe('1 document');
  });

  it('shows a location as one value', () => {
    const changes = [
      { field: 'latitude', before: '-33.5', after: '-33.6' },
      { field: 'longitude', before: '151.1', after: '151.2' },
    ];
    expect(shownValue(changes[0], 'after', changes, names)).toBe('-33.6, 151.2');
  });
});

describe('helpers', () => {
  it('spots long text, and only mentions a connection worth saying', () => {
    expect(isLongText(JSON.stringify('short'))).toBe(false);
    expect(isLongText(JSON.stringify('line one\nline two'))).toBe(true);
    expect(viaPhrase('tally-web')).toBe('on the web');
    expect(viaPhrase('dev')).toBeNull();
  });

  it('groups by Sydney day, newest first', () => {
    // 12:30 am on 4 December in Sydney (AEDT, UTC+11) is still 3 December in UTC.
    const justAfterMidnight = Date.UTC(2026, 11, 3, 13, 30) / 1000;
    const lateEvening = Date.UTC(2026, 11, 3, 11) / 1000; // 10 pm on 3 December in Sydney
    const days = groupByDay([
      event({ id: 'a', at: lateEvening }),
      event({ id: 'b', at: justAfterMidnight }),
      event({ id: 'c', at: justAfterMidnight - 60 }),
    ]);
    expect(days.map((d) => d.events.map((e) => e.id))).toEqual([['b', 'c'], ['a']]);
    expect(days[0].day).toMatch(/4 December 2026/);
    expect(days[1].day).toMatch(/3 December 2026/);
  });
});

describe('createHistoryApi', () => {
  it('reads the history through the record type’s own field', async () => {
    const request = jest.fn().mockResolvedValue({ record: { history: [event()] } });
    const api = createHistoryApi(request);
    await expect(api.get('map_pin', 'pin1')).resolves.toHaveLength(1);
    expect(request.mock.calls[0][0]).toContain('record: mapPin(id: $id)');
    expect(request.mock.calls[0][1]).toEqual({ id: 'pin1' });
  });

  it('is null for a record that has gone', async () => {
    const api = createHistoryApi(jest.fn().mockResolvedValue({ record: null }));
    await expect(api.get('task', 't1')).resolves.toBeNull();
  });
});
