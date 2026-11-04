import { useMemo } from 'react';

import { createGraphQLRequest, type GraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockPasskeysApi } from '@/mocks/passkeys';

import type { Passkey, PasskeysApi } from './types';

const PASSKEY = 'id name createdAt lastUsedAt signsInToSeslogin';

// SESLogin's Tally passkeys API (`tallyViewer.passkeys`, `renameTallyPasskey`,
// `deleteTallyPasskey`). See "Tally sign-in" in its api/README.md.
export function createPasskeysApi(request: GraphQLRequest): PasskeysApi {
  return {
    async list() {
      const data = await request<{ tallyViewer: { passkeys: Passkey[] } }>(
        `query TallyPasskeys { tallyViewer { passkeys { ${PASSKEY} } } }`,
      );
      return data.tallyViewer.passkeys;
    },

    async rename(id, name) {
      const data = await request<{ renameTallyPasskey: Passkey }>(
        `mutation TallyRenamePasskey($id: ID!, $name: String!) {
          renameTallyPasskey(id: $id, name: $name) { ${PASSKEY} }
        }`,
        { id, name },
      );
      return data.renameTallyPasskey;
    },

    async remove(id) {
      await request('mutation TallyDeletePasskey($id: ID!) { deleteTallyPasskey(id: $id) }', { id });
    },
  };
}

// The passkeys API for the signed-in member, or the in-memory one in mock mode.
export function usePasskeysApi(): PasskeysApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockPasskeysApi : createPasskeysApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
