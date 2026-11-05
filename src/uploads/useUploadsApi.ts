import { useMemo } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockUploadsApi } from '@/mocks/uploads';

import { createUploadsApi } from './api';
import type { UploadsApi } from './types';

// The upload API for the signed-in member: SESLogin's, or an in-memory one with
// EXPO_PUBLIC_MOCK_AUTH=1.
export function useUploadsApi(): UploadsApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockUploadsApi : createUploadsApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
