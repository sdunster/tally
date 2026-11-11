import { useMemo } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockMembersApi } from '@/mocks/members';

import { createMembersApi } from './api';
import type { MembersApi } from './types';

export function useMembersApi(): MembersApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockMembersApi : createMembersApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
