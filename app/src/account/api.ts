import { useMemo } from 'react';

import { createGraphQLRequest, type GraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';

export type AccountApi = {
  // Delete the signed-in user's account for good (`deleteMyAccount`; see
  // api/src/graphql/account.rs). This device's token stops working, so sign out after.
  deleteAccount(): Promise<void>;
};

export function createAccountApi(request: GraphQLRequest): AccountApi {
  return {
    async deleteAccount() {
      await request<{ deleteMyAccount: boolean }>('mutation TallyDeleteMyAccount { deleteMyAccount }');
    },
  };
}

// In mock mode there is no account to delete: the screen just signs out.
const mockAccountApi: AccountApi = { async deleteAccount() {} };

export function useAccountApi(): AccountApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockAccountApi : createAccountApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
