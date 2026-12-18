import { router } from 'expo-router';
import { useCallback } from 'react';

import { useDocumentsSelect } from '@/documents/DocumentsContext';
import { useMapSelect } from '@/map/MapContext';

import type { SearchResult, StowedResult } from './db';
import type { ServerResult } from './server';

// Opens what a result is. The Map and Documents show one unit at a time, with one of its
// layers or folders, so those are chosen first, the same as choosing them there.
export function useOpenResult(): (result: SearchResult) => void {
  const selectMap = useMapSelect();
  const selectDocuments = useDocumentsSelect();
  return useCallback(
    ({ type, id, scope, data }) => {
      switch (type) {
        case 'EQUIPMENT':
          return router.push({ pathname: '/equipment-item', params: { id } });
        case 'STOWED_ITEM': {
          const { vehicle, trackedAs } = data as StowedResult;
          return trackedAs
            ? router.push({ pathname: '/equipment-item', params: { id: trackedAs } })
            : router.push({ pathname: '/stowed-equipment', params: { id: vehicle.id, item: id } });
        }
        case 'DOCUMENT':
          return router.push({ pathname: '/document-item', params: { id } });
        case 'DOCUMENT_FOLDER':
          selectDocuments(scope, id);
          return router.push('/documents');
        case 'CHECKLIST':
          return router.push({ pathname: '/checklist', params: { id } });
        case 'ON_CALL_ROLE':
          return router.push({ pathname: '/oncall-item', params: { id } });
        case 'MAP_PIN':
          selectMap(scope, null);
          return router.push({ pathname: '/map', params: { pin: id } });
        case 'MAP_LAYER':
          selectMap(scope, id);
          return router.push('/map');
        case 'SHARED_CONTACT':
          // Its row has the buttons to call, text and email; its only screen is for editing.
          return;
      }
    },
    [selectMap, selectDocuments],
  );
}

// Opens what a server result is. These screens load it from the server, as they do from
// their own apps.
export function openServerResult({ type, id, meetingId }: ServerResult): void {
  switch (type) {
    case 'TASK':
      return router.push({ pathname: '/task', params: { id } });
    case 'CALENDAR_EVENT':
      return router.push({ pathname: '/calendar-event', params: { id } });
    case 'RESERVATION':
      return router.push({ pathname: '/reservation', params: { id } });
    case 'MEETING':
      return router.push({ pathname: '/meeting', params: { id } });
    case 'AGENDA_ITEM':
      return router.push({ pathname: '/meeting', params: meetingId ? { id: meetingId, itemId: id } : { itemId: id } });
  }
}
