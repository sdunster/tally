import { useMemo } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockNotesApi } from '@/mocks/notes';
import { createNotesApi } from '@/notes/api';
import type { NotesApi } from '@/notes/types';

// The Notes API, for saving minutes as a note at the meeting's own unit (the Notes app's
// screens create at whichever unit it has selected).
export function useNotesApi(): NotesApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockNotesApi : createNotesApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
