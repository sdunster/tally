import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

import type { Palette } from '@/theme/colors';

import { parseTarget } from '@/availability/logic';

import type { AppNotification } from './types';

// The server caps the count at 100, so anything above 99 shows as "99+".
export function badgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? '99+' : String(count);
}

// "5m", "2h", "3d", "2w" for a notification created at `createdAt` (Unix seconds).
export function formatRelative(createdAt: number, nowSeconds: number): string {
  const s = Math.max(0, nowSeconds - createdAt);
  if (s < 60) return 'now';
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

type SourceStyle = { icon: ComponentProps<typeof Ionicons>['name']; color: keyof Palette; label: string };

// The same icons and colours as the Feed's kinds (feedKindStyle in src/mocks/feed.ts).
const SOURCE_STYLES: Record<string, SourceStyle> = {
  reservations: { icon: 'calendar', color: 'info', label: 'Reservations' },
  oncall: { icon: 'call', color: 'success', label: 'On call' },
  equipment: { icon: 'construct', color: 'danger', label: 'Equipment' },
  tasks: { icon: 'checkbox', color: 'accent', label: 'Tasks' },
  members: { icon: 'people', color: 'info', label: 'Members' },
  availability: { icon: 'hand-left', color: 'success', label: 'Availability' },
};

const UNKNOWN_SOURCE: SourceStyle = { icon: 'notifications', color: 'accent', label: 'Notification' };

export function sourceStyle(source: string): SourceStyle {
  return SOURCE_STYLES[source] ?? UNKNOWN_SOURCE;
}

export type NotificationRoute =
  | { pathname: '/(tabs)/(more)/availability-day'; params: { locationId: string; date: string } }
  | { pathname: '/(tabs)/(more)/equipment-item'; params: { id: string } }
  | { pathname: '/(tabs)/(more)/oncall-item'; params: { id: string } }
  | { pathname: '/(tabs)/(more)/reservation'; params: { id: string } }
  | { pathname: '/(tabs)/(more)/task'; params: { id: string } }
  | { pathname: '/(tabs)/(more)/topic'; params: { id: string } }
  | { pathname: '/profile/members'; params: { locationId: string } }
  | { pathname: '/profile/unit-sop'; params: { locationId: string } };

// Where tapping a notification goes, or null when it has no target Tally knows. The target
// screens live in the apps' shared route group, which the Feed stack doesn't have, so they
// open in the More tab's stack (with More underneath), where Profile opens Notifications too.
export function notificationRoute(n: Pick<AppNotification, 'targetType' | 'targetId'>): NotificationRoute | null {
  if (!n.targetId) return null;
  switch (n.targetType) {
    case 'equipment':
      return { pathname: '/(tabs)/(more)/equipment-item', params: { id: n.targetId } };
    case 'on_call_role':
      return { pathname: '/(tabs)/(more)/oncall-item', params: { id: n.targetId } };
    case 'reservation':
      return { pathname: '/(tabs)/(more)/reservation', params: { id: n.targetId } };
    case 'task':
      return { pathname: '/(tabs)/(more)/task', params: { id: n.targetId } };
    case 'agenda_item':
      return { pathname: '/(tabs)/(more)/topic', params: { id: n.targetId } };
    // A unit asked who is available on a day: that day, at that unit.
    case 'availability': {
      const target = parseTarget(n.targetId);
      return target ? { pathname: '/(tabs)/(more)/availability-day', params: target } : null;
    }
    // Someone asked to join a unit this admin runs: its Members screen.
    case 'location_members':
      return { pathname: '/profile/members', params: { locationId: n.targetId } };
    // A unit the user was let into: its settings, where they can see it.
    case 'location':
      return { pathname: '/profile/unit-sop', params: { locationId: n.targetId } };
    default:
      return null;
  }
}

// Marks the listed notifications read. `changed` is how many were unread before, which is
// how far the unread count drops.
export function applyMarkRead(
  items: AppNotification[],
  ids: string[],
  at: number,
): { items: AppNotification[]; changed: number } {
  const wanted = new Set(ids);
  let changed = 0;
  const next = items.map((n) => {
    if (!wanted.has(n.id) || n.read) return n;
    changed++;
    return { ...n, read: true, readAt: at };
  });
  return { items: next, changed };
}

export function applyMarkAllRead(items: AppNotification[], at: number): AppNotification[] {
  return items.map((n) => (n.read ? n : { ...n, read: true, readAt: at }));
}

// Puts earlier copies of notifications back, undoing a mark-read the server refused.
export function restoreItems(items: AppNotification[], previous: AppNotification[]): AppNotification[] {
  const byId = new Map(previous.map((n) => [n.id, n]));
  return items.map((n) => byId.get(n.id) ?? n);
}

// Appends a page, skipping notifications already listed (new ones arriving shift the pages).
export function appendPage(items: AppNotification[], page: AppNotification[]): AppNotification[] {
  const seen = new Set(items.map((n) => n.id));
  return [...items, ...page.filter((n) => !seen.has(n.id))];
}
