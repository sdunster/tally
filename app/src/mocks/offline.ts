import type { SQLiteDatabase } from 'expo-sqlite';

import { writeTransaction } from '@/contacts/db';
import type { Scope, StoredRecord, SyncType } from '@/offline/types';
import { instanceScope } from '@/offline/types';
import { rebuildSearchIndex } from '@/search/indexing';
import { fromSynced } from '@/sharedcontacts/types';

import { mockChecklistsApi } from './checklists';
import { mockDocumentsApi } from './documents';
import { mockEquipmentApi, mockStowedItems } from './equipment';
import { mockMapApi } from './map';
import { mockOnCallApi } from './oncall';
import { mockSyncedSharedContacts } from './sharedcontacts';
import { mockUnits } from './units';

const STATEWIDE = instanceScope('mock');

async function unitRecords(unit: string): Promise<StoredRecord[]> {
  const of = (type: SyncType, list: { id: string }[]) => list.map((data) => ({ type, id: data.id, data }));
  return [
    ...of('EQUIPMENT', await mockEquipmentApi.list(unit)),
    ...of('DOCUMENT', await mockDocumentsApi.documents(unit, null)),
    ...of('DOCUMENT_FOLDER', await mockDocumentsApi.folders(unit)),
    ...of('CHECKLIST', await mockChecklistsApi.checklists(unit)),
    ...of('ON_CALL_ROLE', await mockOnCallApi.roles(unit)),
    ...of('MAP_PIN', await mockMapApi.mapPins(unit, null)),
    ...of('MAP_LAYER', await mockMapApi.mapLayers(unit)),
    ...of('STOWED_ITEM', mockStowedItems(unit)),
  ];
}

// Fills the offline copy from the mocks as they are at launch, for Search: there's no mock
// change feed, so changes made after that aren't found. Members are left to
// MockContactsProvider, which fills Contacts' own tables. This writes the records directly,
// as the store would rebuild those tables from them.
export async function seedOffline(db: SQLiteDatabase) {
  const records: [Scope, StoredRecord][] = [];
  for (const { id } of mockUnits) for (const r of await unitRecords(id)) records.push([id, r]);
  for (const contact of mockSyncedSharedContacts()) {
    const data = fromSynced(contact, false);
    records.push([contact.locationId ?? STATEWIDE, { type: 'SHARED_CONTACT', id: contact.id, data }]);
  }
  await writeTransaction(db, async (txn) => {
    await txn.runAsync('DELETE FROM offline_records');
    await txn.runAsync('DELETE FROM offline_scopes');
    for (const [scope, r] of records) {
      await txn.runAsync('INSERT INTO offline_records (type, id, scope, data, generation) VALUES (?, ?, ?, ?, 1)', [
        r.type,
        r.id,
        scope,
        JSON.stringify(r.data),
      ]);
    }
    for (const { id, name } of [...mockUnits, { id: STATEWIDE, name: 'Statewide' }]) {
      await txn.runAsync(
        `INSERT INTO offline_scopes (scope, name, types, cursor, generation, snapshotting, last_synced_at)
         VALUES (?, ?, '', NULL, 1, 0, ?)`,
        [id, name, Date.now()],
      );
    }
    await rebuildSearchIndex(txn);
  });
}
