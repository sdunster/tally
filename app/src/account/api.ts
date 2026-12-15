import { useMemo } from 'react';

import { createGraphQLRequest, type GraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';

export type AccountApi = {
  // Delete the signed-in user's account for good (`deleteMyAccount`; see
  // api/src/graphql/account.rs). This device's token stops working, so sign out after.
  deleteAccount(): Promise<void>;
  // The mobile number the member shares with their units; null if none.
  myMobile(): Promise<string | null>;
  // Set it (`updateMyMobile`); blank removes it. The API checks it's a phone number.
  setMyMobile(mobile: string): Promise<void>;
};

export function createAccountApi(request: GraphQLRequest): AccountApi {
  return {
    async deleteAccount() {
      await request<{ deleteMyAccount: boolean }>('mutation TallyDeleteMyAccount { deleteMyAccount }');
    },
    async myMobile() {
      const data = await request<{ tallyViewer: { mobile: string | null } }>(
        'query TallyMyMobile { tallyViewer { mobile } }',
      );
      return data.tallyViewer.mobile;
    },
    async setMyMobile(mobile) {
      await request<{ updateMyMobile: string }>(
        'mutation TallyUpdateMyMobile($mobile: String) { updateMyMobile(mobile: $mobile) }',
        { mobile: mobile.trim() || null },
      );
    },
  };
}

// In mock mode there is no account to delete (the screen just signs out), and the mobile
// number lives only as long as the app.
let mockMobile: string | null = null;
const mockAccountApi: AccountApi = {
  async deleteAccount() {},
  async myMobile() {
    return mockMobile;
  },
  async setMyMobile(mobile) {
    mockMobile = mobile.trim() || null;
  },
};

export function useAccountApi(): AccountApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockAccountApi : createAccountApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
