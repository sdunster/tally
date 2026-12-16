import { byName, withLinkedDocuments, withStoredPhotos, type OfflineReads } from '@/offline/reads';

import type { Equipment, EquipmentApi } from './types';

// Equipment as the API would send it now: with its documents' current titles, and the photos
// that are on the phone.
async function current(reads: OfflineReads, items: Equipment[]): Promise<Equipment[]> {
  return withStoredPhotos(reads, await withLinkedDocuments(reads, items));
}

// The Equipment API, reading from the offline copy without a connection. The log isn't kept
// offline, so equipment read from the copy has an empty one (a real log never is).
export function offlineEquipment(api: EquipmentApi, reads: OfflineReads): EquipmentApi {
  return {
    list: (locationId) =>
      reads.read(
        () => api.list(locationId),
        async () => {
          const items = await reads.list<Equipment>('EQUIPMENT', locationId);
          return items && current(reads, items.sort(byName((e) => e.name)));
        },
      ),
    get: (id) =>
      reads.read(
        () => api.get(id),
        async () => {
          const item = await reads.one<Equipment>('EQUIPMENT', id);
          return item && { ...(await current(reads, [item]))[0], log: [] };
        },
      ),
    create: (...args) => reads.save('EQUIPMENT', () => api.create(...args)),
    update: (...args) => reads.save('EQUIPMENT', () => api.update(...args)),
    remove: (id) => reads.remove('EQUIPMENT', id, () => api.remove(id)),
    changeStatus: (...args) => reads.save('EQUIPMENT', () => api.changeStatus(...args)),
    check: (...args) => reads.save('EQUIPMENT', () => api.check(...args)),
  };
}
