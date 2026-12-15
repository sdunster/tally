import { byName, type OfflineReads } from '@/offline/reads';

import type { Checklist, ChecklistsApi } from './types';

// The Checklists API, reading the checklists themselves from the offline copy without a
// connection. Runs aren't kept offline, and working through one saves each tick.
export function offlineChecklists(api: ChecklistsApi, reads: OfflineReads): ChecklistsApi {
  return {
    checklists: (locationId) =>
      reads.read(
        () => api.checklists(locationId),
        async () => (await reads.list<Checklist>('CHECKLIST', locationId))?.sort(byName((l) => l.name)),
      ),
    checklist: (id) =>
      reads.read(
        () => api.checklist(id),
        () => reads.one<Checklist>('CHECKLIST', id),
      ),
    createChecklist: (...args) => reads.save('CHECKLIST', () => api.createChecklist(...args)),
    updateChecklist: (...args) => reads.save('CHECKLIST', () => api.updateChecklist(...args)),
    deleteChecklist: (id) => reads.remove('CHECKLIST', id, () => api.deleteChecklist(id)),
    runs: (...args) => reads.needsServer(() => api.runs(...args)),
    run: (id) => reads.needsServer(() => api.run(id)),
    startChecklist: (id) => reads.needsServer(() => api.startChecklist(id)),
    setRunItem: (...args) => reads.needsServer(() => api.setRunItem(...args)),
    finishRun: (id) => reads.needsServer(() => api.finishRun(id)),
    deleteRun: (id) => reads.needsServer(() => api.deleteRun(id)),
  };
}
