import { useMemo } from 'react';

import { createGraphQLRequest, type GraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockSignInsApi } from '@/mocks/signins';

import type { SignIn, SignInsApi } from './types';

// SESLogin's Tally sign-ins API (`tallyViewer.signIns`, `revokeTallySignIn`). See
// "Tally sign-ins" in its api/README.md.
export function createSignInsApi(request: GraphQLRequest): SignInsApi {
  return {
    async list() {
      const data = await request<{ tallyViewer: { signIns: SignIn[] } }>(
        'query TallySignIns { tallyViewer { signIns { id clientName createdAt lastUsedAt refreshExpiresAt isCurrent } } }',
      );
      return data.tallyViewer.signIns;
    },

    async revoke(id) {
      await request('mutation TallyRevokeSignIn($id: ID!) { revokeTallySignIn(id: $id) }', { id });
    },
  };
}

// The sign-ins API for the signed-in member, or the in-memory one in mock mode.
export function useSignInsApi(): SignInsApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockSignInsApi : createSignInsApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
