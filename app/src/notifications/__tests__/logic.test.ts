import {
  appendPage,
  applyMarkAllRead,
  applyMarkRead,
  badgeLabel,
  formatRelative,
  notificationRoute,
  restoreItems,
  sourceStyle,
} from '../logic';
import type { AppNotification } from '../types';

function n(id: string, read = false): AppNotification {
  return {
    id,
    source: 'equipment',
    kind: 'equipment.status',
    title: id,
    body: null,
    locationId: 'hornsby',
    targetType: 'equipment',
    targetId: 'e1',
    createdAt: 1000,
    readAt: read ? 1100 : null,
    read,
  };
}

describe('badgeLabel', () => {
  it('hides the badge at zero', () => {
    expect(badgeLabel(0)).toBeNull();
    expect(badgeLabel(-1)).toBeNull();
  });
  it('shows the count, then 99+', () => {
    expect(badgeLabel(1)).toBe('1');
    expect(badgeLabel(99)).toBe('99');
    expect(badgeLabel(100)).toBe('99+');
  });
});

describe('formatRelative', () => {
  it('uses minutes, hours, days and weeks', () => {
    expect(formatRelative(1000, 1000)).toBe('now');
    expect(formatRelative(1000, 1000 + 5 * 60)).toBe('5m');
    expect(formatRelative(1000, 1000 + 2 * 3600 + 30)).toBe('2h');
    expect(formatRelative(1000, 1000 + 3 * 86400)).toBe('3d');
    expect(formatRelative(1000, 1000 + 15 * 86400)).toBe('2w');
  });
  it('treats a future timestamp as now', () => {
    expect(formatRelative(2000, 1000)).toBe('now');
  });
});

describe('sourceStyle', () => {
  it('follows the Feed styles and falls back for unknown sources', () => {
    expect(sourceStyle('oncall').icon).toBe('call');
    expect(sourceStyle('reservations').color).toBe('info');
    expect(sourceStyle('equipment').icon).toBe('construct');
    expect(sourceStyle('tasks').icon).toBe('checkbox');
    expect(sourceStyle('chat')).toMatchObject({ icon: 'notifications', color: 'accent' });
  });
});

describe('notificationRoute', () => {
  it('maps known targets to their screens', () => {
    expect(notificationRoute({ targetType: 'equipment', targetId: 'e1' })).toEqual({
      pathname: '/(tabs)/(more)/equipment-item',
      params: { id: 'e1' },
    });
    expect(notificationRoute({ targetType: 'on_call_role', targetId: 'r1' })).toEqual({
      pathname: '/(tabs)/(more)/oncall-item',
      params: { id: 'r1' },
    });
    expect(notificationRoute({ targetType: 'reservation', targetId: 'v1' })).toEqual({
      pathname: '/(tabs)/(more)/reservation',
      params: { id: 'v1' },
    });
    expect(notificationRoute({ targetType: 'task', targetId: 't1' })).toEqual({
      pathname: '/(tabs)/(more)/task',
      params: { id: 't1' },
    });
  });
  it('opens the day a unit asked about', () => {
    expect(notificationRoute({ targetType: 'availability', targetId: 'u1:2026-11-21' })).toEqual({
      pathname: '/(tabs)/(more)/availability-day',
      params: { locationId: 'u1', date: '2026-11-21' },
    });
    expect(notificationRoute({ targetType: 'availability', targetId: 'u1' })).toBeNull();
  });
  it('opens an agenda item’s topic', () => {
    expect(notificationRoute({ targetType: 'agenda_item', targetId: 'i1' })).toEqual({
      pathname: '/(tabs)/(more)/topic',
      params: { id: 'i1' },
    });
    expect(notificationRoute({ targetType: 'agenda_item', targetId: null })).toBeNull();
  });
  it('has no route for unknown or missing targets', () => {
    expect(notificationRoute({ targetType: 'note', targetId: 'n1' })).toBeNull();
    expect(notificationRoute({ targetType: null, targetId: null })).toBeNull();
    expect(notificationRoute({ targetType: 'equipment', targetId: null })).toBeNull();
  });
});

describe('marking read', () => {
  it('marks only the listed unread ones and counts them', () => {
    const { items, changed } = applyMarkRead([n('a'), n('b'), n('c', true)], ['a', 'c'], 2000);
    expect(changed).toBe(1);
    expect(items[0]).toMatchObject({ read: true, readAt: 2000 });
    expect(items[1].read).toBe(false);
    expect(items[2].readAt).toBe(1100);
  });
  it('marks everything', () => {
    expect(applyMarkAllRead([n('a'), n('b', true)], 2000).map((x) => x.read)).toEqual([true, true]);
  });
  it('restores earlier copies', () => {
    const before = [n('a'), n('b')];
    const { items } = applyMarkRead(before, ['a'], 2000);
    expect(restoreItems(items, [before[0]])).toEqual(before);
  });
});

describe('appendPage', () => {
  it('skips notifications already listed', () => {
    expect(appendPage([n('a'), n('b')], [n('b'), n('c')]).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('notificationRoute for join requests', () => {
  it('opens the Members screen for a unit’s admins', () => {
    expect(notificationRoute({ targetType: 'location_members', targetId: 'kiama' })).toEqual({
      pathname: '/profile/members',
      params: { locationId: 'kiama' },
    });
  });
  it('opens the unit when someone is let in', () => {
    expect(notificationRoute({ targetType: 'location', targetId: 'kiama' })).toEqual({
      pathname: '/profile/unit-sop',
      params: { locationId: 'kiama' },
    });
  });
  it('knows the members source', () => {
    expect(sourceStyle('members').label).toBe('Members');
  });
});
