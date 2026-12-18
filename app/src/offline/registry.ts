import { CHECKLIST_FIELDS } from '@/checklists/api';
import { DOCUMENT_FIELDS, FOLDER_FIELDS } from '@/documents/api';
import { EQUIPMENT_FIELDS } from '@/equipment/api';
import { LAYER_FIELDS, PIN_FIELDS } from '@/map/api';
import { ROLE_FIELDS } from '@/oncall/api';
import { SHARED_CONTACT_FIELDS } from '@/sharedcontacts/api';
import { STOWED_ITEM_FIELDS } from '@/stowage/api';

import type { SyncType } from './types';

type Entry = {
  // The field of `RecordSyncPage` that holds this type.
  field: string;
  // What to ask for: the same fields the app's screens read, so a synced record is the
  // object they already use.
  fields: string;
};

// Each type the offline copy holds. Phase 4 adds what a screen needs besides the record
// itself (side tables) as each app moves over.
export const REGISTRY: Record<SyncType, Entry> = {
  MEMBER: {
    field: 'members',
    fields: 'id personId locationId name firstName lastName mobile role joinedAt',
  },
  SHARED_CONTACT: { field: 'sharedContacts', fields: SHARED_CONTACT_FIELDS },
  CHECKLIST: { field: 'checklists', fields: CHECKLIST_FIELDS },
  MAP_LAYER: { field: 'mapLayers', fields: LAYER_FIELDS },
  MAP_PIN: { field: 'mapPins', fields: PIN_FIELDS },
  EQUIPMENT: { field: 'equipment', fields: EQUIPMENT_FIELDS },
  ON_CALL_ROLE: { field: 'onCallRoles', fields: ROLE_FIELDS },
  DOCUMENT: { field: 'documents', fields: DOCUMENT_FIELDS },
  DOCUMENT_FOLDER: { field: 'documentFolders', fields: FOLDER_FIELDS },
  STOWED_ITEM: { field: 'stowedItems', fields: STOWED_ITEM_FIELDS },
};

export const ALL_TYPES = Object.keys(REGISTRY) as SyncType[];

// The types a unit is synced for. An instance has only its shared contacts.
export const UNIT_TYPES: SyncType[] = ALL_TYPES;
export const INSTANCE_TYPES: SyncType[] = ['SHARED_CONTACT'];

// Sorted and joined, as `ScopeState.types` stores them.
export function typesKey(types: SyncType[]): string {
  return [...new Set(types)].sort().join(',');
}
