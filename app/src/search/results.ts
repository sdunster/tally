import type { Document } from '@/documents/types';
import { statusLabel, typeInfo } from '@/equipment/types';
import { pinTypeInfo, type MapPin } from '@/map/types';
import type { SyncType } from '@/offline/types';
import type { OnCallRole } from '@/oncall/types';
import { placesText, totalQuantity } from '@/stowage/places';

import { dayText, timeText } from '@/calendar/time';
import { formatRange } from '@/reservations/time';
import { dateToDay, formatDay } from '@/tasks/dates';

import type { EquipmentResult, SearchResult, StowedResult } from './db';
import type { ServerResult, ServerType } from './server';

// Each type's heading, and the app whose icon it has, in the order they're shown.
export const SECTIONS: { type: SyncType; title: string; app: string }[] = [
  { type: 'MEMBER', title: 'Members', app: 'contacts' },
  { type: 'SHARED_CONTACT', title: 'Shared contacts', app: 'contacts' },
  { type: 'ON_CALL_ROLE', title: 'On call', app: 'oncall' },
  { type: 'EQUIPMENT', title: 'Equipment', app: 'equipment' },
  { type: 'STOWED_ITEM', title: 'Stowed on vehicles', app: 'equipment' },
  { type: 'DOCUMENT', title: 'Documents', app: 'documents' },
  { type: 'DOCUMENT_FOLDER', title: 'Document folders', app: 'documents' },
  { type: 'CHECKLIST', title: 'Checklists', app: 'checklists' },
  { type: 'MAP_PIN', title: 'Map pins', app: 'map' },
  { type: 'MAP_LAYER', title: 'Map layers', app: 'map' },
];

// The line under a result's title, before its unit: what tells it from others like it.
export function resultDetail({ type, data }: Pick<SearchResult, 'type' | 'data'>): string[] {
  const parts = (): (string | null | undefined)[] => {
    switch (type) {
      case 'EQUIPMENT': {
        const { type: kind, status, stowed } = data as EquipmentResult;
        return [
          typeInfo(kind).label,
          statusLabel(status),
          stowed && `${stowed.vehicle.name}, ${placesText(stowed.item.places)}`,
        ];
      }
      case 'STOWED_ITEM': {
        const { vehicle, places } = data as StowedResult;
        const quantity = totalQuantity(places);
        return [vehicle.name, placesText(places), quantity == null ? null : `Qty ${quantity.toLocaleString('en-AU')}`];
      }
      case 'DOCUMENT':
        return [(data as Document).kind === 'PDF' ? 'PDF' : 'Note'];
      case 'ON_CALL_ROLE': {
        const { primary, secondaries } = data as OnCallRole;
        return [
          [primary, ...secondaries]
            .flatMap((p) => p?.name ?? [])
            .filter(Boolean)
            .join(', '),
        ];
      }
      case 'MAP_PIN': {
        const p = data as MapPin;
        return [pinTypeInfo(p.type)?.label, p.address];
      }
      default:
        return [];
    }
  };
  return parts().filter((p): p is string => !!p);
}

// The server's types, after the phone's: headings and the apps whose icons they have.
export const SERVER_SECTIONS: { type: ServerType; title: string; app: string }[] = [
  { type: 'TASK', title: 'Tasks', app: 'tasks' },
  { type: 'CALENDAR_EVENT', title: 'Calendar', app: 'calendar' },
  { type: 'RESERVATION', title: 'Reservations', app: 'reservations' },
  { type: 'MEETING', title: 'Meetings', app: 'agendas' },
  { type: 'AGENDA_ITEM', title: 'Agenda topics', app: 'agendas' },
];

const day = (unixSeconds: number) => dateToDay(new Date(unixSeconds * 1000));

// "Tue 18 Nov, 7:30 pm", with the year when it isn't this one.
function when(unixSeconds: number, now: Date): string {
  return `${dayText(day(unixSeconds), dateToDay(now))}, ${timeText(unixSeconds)}`;
}

// The line under a server result's title, before its unit: when it is, and what it's in or
// who it's for.
export function serverDetail(r: ServerResult, now: Date = new Date()): string[] {
  const today = dateToDay(now);
  const parts = (): (string | null)[] => {
    switch (r.type) {
      case 'TASK':
        return [
          r.completedAt != null
            ? `Completed ${formatDay(day(r.completedAt), today)}`
            : r.done
              ? 'Completed'
              : r.dueDate
                ? `Due ${formatDay(r.dueDate, today)}`
                : null,
          r.context,
        ];
      case 'CALENDAR_EVENT': {
        const { startTime, endTime } = r;
        let time: string | null = null;
        if (startTime != null && endTime != null) time = formatRange({ startTime, endTime }, now, true);
        else if (r.startDate) {
          time =
            r.endDate && r.endDate !== r.startDate
              ? `${dayText(r.startDate, today)} – ${dayText(r.endDate, today)}`
              : dayText(r.startDate, today);
        }
        return [time, r.context];
      }
      case 'RESERVATION': {
        const { startTime, endTime } = r;
        return [
          startTime != null && endTime != null ? formatRange({ startTime, endTime }, now, true) : null,
          r.context,
        ];
      }
      case 'MEETING':
        return [r.startTime != null ? when(r.startTime, now) : null, r.done ? 'Finished' : null];
      case 'AGENDA_ITEM':
        return [r.context, r.startTime != null ? dayText(day(r.startTime), today) : null];
    }
  };
  return parts().filter((p): p is string => !!p);
}
