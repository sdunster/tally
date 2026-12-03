import { useMemo } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockHistoryApi } from '@/mocks/history';

import { createHistoryApi } from './api';
import type { HistoryApi } from './types';

// The History API for the signed-in member (or the mocks).
export function useHistoryApi(): HistoryApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockHistoryApi : createHistoryApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
