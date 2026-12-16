import type { Document } from '@/documents/types';
import { statusLabel, typeInfo, type Equipment } from '@/equipment/types';
import { pinTypeInfo, type MapPin } from '@/map/types';
import type { SyncType } from '@/offline/types';
import type { OnCallRole } from '@/oncall/types';

import type { SearchResult } from './db';

// Each type's heading, and the app whose icon it has, in the order they're shown.
export const SECTIONS: { type: SyncType; title: string; app: string }[] = [
  { type: 'MEMBER', title: 'Members', app: 'contacts' },
  { type: 'SHARED_CONTACT', title: 'Shared contacts', app: 'contacts' },
  { type: 'ON_CALL_ROLE', title: 'On call', app: 'oncall' },
  { type: 'EQUIPMENT', title: 'Equipment', app: 'equipment' },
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
        const e = data as Equipment;
        return [typeInfo(e.type).label, statusLabel(e.status)];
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
