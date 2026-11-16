import { formatFullDay } from '@/availability/logic';
import { applyMarkAllRead, applyMarkRead } from '@/notifications/logic';
import type { AppNotification, NotificationsApi } from '@/notifications/types';
import { addDays, todaySydney } from '@/tasks/dates';

// An in-memory stand-in for the notifications API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// State lasts until the app reloads. The targets use the first mock equipment, role and
// reservation ids, so tapping a row opens the sample data from those mocks.

const now = () => Math.floor(Date.now() / 1000);

function seed(
  id: string,
  n: Omit<AppNotification, 'id' | 'createdAt' | 'readAt' | 'read' | 'locationId'>,
  minutesAgo: number,
  read: boolean,
): AppNotification {
  const createdAt = now() - minutesAgo * 60;
  return { id, locationId: 'kiama', createdAt, readAt: read ? createdAt + 300 : null, read, ...n };
}

let items: AppNotification[] = [
  seed(
    'n1',
    {
      source: 'reservations',
      kind: 'reservation.for_you',
      title: 'Cat 1 Truck reserved for you',
      body: 'Sam Whitfield reserved it for Sat 25 Oct, 0800 to 1600.',
      targetType: 'reservation',
      targetId: 'mock-reservation-1',
    },
    5,
    false,
  ),
  seed(
    'n-availability',
    {
      source: 'availability',
      kind: 'availability.requested',
      title: `Are you available ${formatFullDay(addDays(todaySydney(), 2), todaySydney()).replace(',', '')}?`,
      body: 'Sam Smith asked the unit to say who is available.',
      targetType: 'availability',
      targetId: `kiama:${addDays(todaySydney(), 2)}`,
    },
    40,
    false,
  ),
  seed(
    'n2',
    {
      source: 'oncall',
      kind: 'oncall.assigned',
      title: 'You are Duty Officer',
      body: 'Priya Shah put you on as Duty Officer from Mon 27 Oct 0800.',
      targetType: 'on_call_role',
      targetId: 'mock-role-1',
    },
    95,
    false,
  ),
  seed(
    'n3',
    {
      source: 'equipment',
      kind: 'equipment.status',
      title: 'Rope R-014 is now Out of service',
      body: 'Sheath glazing found at inspection.',
      targetType: 'equipment',
      targetId: 'mock-equipment-1',
    },
    60 * 5,
    false,
  ),
  seed(
    'n4',
    {
      source: 'reservations',
      kind: 'reservation.for_you',
      title: 'Storm trailer reserved for you',
      body: 'Jordan Lee reserved it for Thu 23 Oct, 1800 to 2200.',
      targetType: 'reservation',
      targetId: 'mock-reservation-2',
    },
    60 * 30,
    true,
  ),
  seed(
    'n5',
    {
      source: 'oncall',
      kind: 'oncall.assigned',
      title: 'You are Duty Incident Commander',
      body: null,
      targetType: 'on_call_role',
      targetId: 'mock-role-2',
    },
    60 * 24 * 4,
    true,
  ),
  seed(
    'n6',
    {
      source: 'equipment',
      kind: 'equipment.status',
      title: 'Generator G-02 is back in service',
      body: 'Serviced and tested.',
      targetType: 'equipment',
      targetId: 'mock-equipment-2',
    },
    60 * 24 * 9,
    true,
  ),
];

const unread = () => items.filter((n) => !n.read).length;

export const mockNotificationsApi: NotificationsApi = {
  async list() {
    return { notifications: items, hasNextPage: false, endCursor: null };
  },
  async unreadCount() {
    return unread();
  },
  async markRead(ids) {
    items = applyMarkRead(items, ids, now()).items;
    return unread();
  },
  async markAllRead() {
    items = applyMarkAllRead(items, now());
    return unread();
  },
};
