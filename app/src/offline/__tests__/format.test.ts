import { savedText, scopeState, summary } from '../format';
import type { OfflineStatus } from '../OfflineContext';
import type { ScopeState } from '../types';

const NOW = new Date(2026, 11, 16, 9).getTime();
const MINUTE = 60 * 1000;

const scope = (id: string, lastSyncedAt: number | null): ScopeState => ({
  scope: id,
  name: `${id} Unit`,
  types: '',
  cursor: null,
  generation: 0,
  snapshotting: false,
  lastSyncedAt,
});
const status = (fields: Partial<OfflineStatus>): OfflineStatus => ({
  syncing: false,
  lastSyncedAt: null,
  error: null,
  failed: [],
  current: null,
  scopes: [],
  ...fields,
});
const kiama = scope('Kiama', NOW - 3 * MINUTE);
const synced = { lastSyncedAt: NOW - 3 * MINUTE, scopes: [kiama] };

describe('summary', () => {
  it('says when everything was last saved', () => {
    expect(summary(status(synced), true, NOW)).toEqual({
      tone: 'ok',
      title: 'Up to date',
      detail: 'Last updated 3 min ago',
    });
  });

  it('names the unit it is on', () => {
    expect(summary(status({ ...synced, syncing: true }), true, NOW).detail).toBe('Checking for changes');
    const first = status({ syncing: true, current: 'Kiama', scopes: [scope('Kiama', null)] });
    expect(summary(first, true, NOW)).toEqual({ tone: 'busy', title: 'Downloading…', detail: 'Kiama Unit' });
  });

  it('puts being offline before a failure, which it usually explains', () => {
    const failed = status({ ...synced, error: 'Network request failed' });
    expect(summary(failed, false, NOW)).toMatchObject({ tone: 'offline', detail: 'Last updated 3 min ago' });
    expect(summary(failed, true, NOW)).toMatchObject({ tone: 'problem', title: 'Couldn’t update' });
  });

  it('doesn’t claim to be up to date with a unit missing', () => {
    expect(summary(status({}), true, NOW).title).toBe('Nothing saved yet');
    const part = status({ scopes: [kiama, scope('Bega', null)] });
    expect(summary(part, true, NOW).title).toBe('Not finished');
    expect(summary(part, false, NOW).detail).toBe('Some of it hasn’t been downloaded yet');
  });
});

describe('scopeState', () => {
  it('says how each unit is', () => {
    const bega = scope('Bega', null);
    const syncing = status({ syncing: true, current: 'Kiama', scopes: [kiama, bega] });
    expect(scopeState(kiama, syncing, NOW)).toBe('Updating…');
    expect(scopeState(bega, syncing, NOW)).toBe('Waiting');
    expect(scopeState(bega, status({}), NOW)).toBe('Not finished');
    expect(scopeState(kiama, status(synced), NOW)).toBe('3 min ago');
    expect(scopeState(kiama, status({ ...synced, failed: ['Kiama'] }), NOW)).toBe('Couldn’t update');
  });
});

describe('savedText', () => {
  it('lists what there is, leaving out layers, folders and what there is none of', () => {
    expect(savedText({ MEMBER: 1042, CHECKLIST: 1, MAP_LAYER: 3, DOCUMENT: 0 })).toBe('1,042 members, 1 checklist');
    expect(savedText({ MAP_LAYER: 3 })).toBeNull();
    expect(savedText(undefined)).toBeNull();
  });
});
