import { byName, withLinkedDocuments, withStoredPhotos, type OfflineReads } from '@/offline/reads';

import type { MapApi, MapLayer, MapPin } from './types';

// Pins as the API would send them now: renaming or deleting a layer doesn't change its pins'
// own records, and neither does renaming a document they link. Their photos are those on the
// phone, where they've been downloaded.
async function current(reads: OfflineReads, locationId: string, pins: MapPin[]): Promise<MapPin[]> {
  const stored = await reads.list<MapLayer>('MAP_LAYER', locationId);
  const layers = new Map(stored?.map((l) => [l.id, l]));
  const named = pins.map((p) => {
    if (!stored) return p;
    const layer = p.layer && layers.get(p.layer.id);
    return { ...p, layer: layer ? { id: layer.id, name: layer.name } : null };
  });
  return withStoredPhotos(reads, await withLinkedDocuments(reads, named));
}

// The Map API, reading pins and layers from the offline copy without a connection.
export function offlineMap(api: MapApi, reads: OfflineReads): MapApi {
  return {
    mapLayers: (locationId) =>
      reads.read(
        () => api.mapLayers(locationId),
        async () => (await reads.list<MapLayer>('MAP_LAYER', locationId))?.sort(byName((l) => l.name)),
      ),
    mapPins: (locationId, layerId) =>
      reads.read(
        () => api.mapPins(locationId, layerId),
        async () => {
          const pins = await reads.list<MapPin>('MAP_PIN', locationId);
          const shown = pins?.filter((p) => !layerId || p.layer?.id === layerId).sort(byName((p) => p.title));
          return shown && current(reads, locationId, shown);
        },
      ),
    mapPin: (id) =>
      reads.read(
        () => api.mapPin(id),
        async () => {
          const pin = await reads.one<MapPin>('MAP_PIN', id);
          return pin && (await current(reads, pin.locationId, [pin]))[0];
        },
      ),
    createMapPin: (...args) => reads.save('MAP_PIN', () => api.createMapPin(...args)),
    updateMapPin: (...args) => reads.save('MAP_PIN', () => api.updateMapPin(...args)),
    deleteMapPin: (id) => reads.remove('MAP_PIN', id, () => api.deleteMapPin(id)),
    createMapLayer: (...args) => reads.save('MAP_LAYER', () => api.createMapLayer(...args)),
    renameMapLayer: (...args) => reads.save('MAP_LAYER', () => api.renameMapLayer(...args)),
    deleteMapLayer: (id) => reads.remove('MAP_LAYER', id, () => api.deleteMapLayer(id)),
  };
}
