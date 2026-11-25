import { router } from 'expo-router';
import { useCallback } from 'react';

import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { useOnCall } from '@/oncall/OnCallContext';
import { useReservationsContext } from '@/reservations/ReservationsContext';

import { notificationRoute } from './logic';
import { useNotifications } from './NotificationsContext';
import type { AppNotification } from './types';

export type OpenableNotification = Pick<AppNotification, 'id' | 'read' | 'locationId' | 'targetType' | 'targetId'>;

// Opening a notification, from the inbox or a tapped push: mark it read and go to what it
// is about. Needs the apps' contexts, so only works under the tabs layout.
export function useOpenNotification(): (n: OpenableNotification) => void {
  const { markRead } = useNotifications();
  const selectEquipmentUnit = useEquipmentContext().select;
  const selectOnCallUnit = useOnCall().select;
  const selectReservationsUnit = useReservationsContext().select;

  return useCallback(
    (n: OpenableNotification) => {
      if (!n.read) markRead([n.id]);
      const route = notificationRoute(n);
      if (!route) return;
      // The target screens read their record by id; selecting the unit too keeps the
      // app's own list on the same unit when you go back to it.
      if (n.locationId) {
        if (n.targetType === 'equipment') selectEquipmentUnit(n.locationId);
        else if (n.targetType === 'on_call_role') selectOnCallUnit(n.locationId);
        else if (n.targetType === 'reservation') selectReservationsUnit(n.locationId);
      }
      router.push(route);
    },
    [markRead, selectEquipmentUnit, selectOnCallUnit, selectReservationsUnit],
  );
}
