import { useMemo } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockTasksApi } from '@/mocks/tasks';
import { createTasksApi } from '@/tasks/api';
import type { TasksApi } from '@/tasks/types';

// The Tasks API, for creating a task from a topic at the meeting's own unit (the Tasks app's
// screens create at whichever unit it has selected).
export function useTasksApi(): TasksApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockTasksApi : createTasksApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
