import type { GraphQLRequest } from '@/api/graphql';

import type { QuickPick, SignInApi, SignInCategory, SignInPeriod, SignInStatus } from './types';

const CATEGORY = 'id name enabled groupName shortName icon';
const PERIOD = 'id version startTime endTime';

// SESLogin's self sign-in API (`selfSignInStatus`, `selfSignIn`, `selfSignOut`).
export function createSignInApi(request: GraphQLRequest): SignInApi {
  return {
    async status() {
      const data = await request<{ selfSignInStatus: SignInStatus | null }>(
        `query TallySignInStatus {
          selfSignInStatus {
            person { id firstName lastName }
            location { id name }
            openPeriod { ${PERIOD} }
            whosHere { id name guest startTime isMe }
          }
        }`,
      );
      return data.selfSignInStatus;
    },

    async quickPick() {
      const data = await request<{ selfSignInStatus: { quickPick: QuickPick | null } | null }>(
        `query TallyQuickPick {
          selfSignInStatus {
            quickPick {
              personCategories { category { ${CATEGORY} } }
              locationCategories { category { ${CATEGORY} } }
            }
          }
        }`,
      );
      return data.selfSignInStatus?.quickPick ?? null;
    },

    async categories() {
      const data = await request<{ categories: SignInCategory[] }>(
        `query TallyCategories { categories { ${CATEGORY} } }`,
      );
      return data.categories;
    },

    async signIn() {
      const data = await request<{ selfSignIn: SignInPeriod }>(
        `mutation TallySignIn { selfSignIn { ${PERIOD} } }`,
      );
      return data.selfSignIn;
    },

    async signOut(input) {
      const data = await request<{ selfSignOut: SignInPeriod }>(
        `mutation TallySignOut($id: ID!, $expectedVersion: Int!, $startTime: Int!, $endTime: Int!, $categoryId: ID!) {
          selfSignOut(id: $id, expectedVersion: $expectedVersion, startTime: $startTime, endTime: $endTime, categoryId: $categoryId) {
            ${PERIOD}
          }
        }`,
        input,
      );
      return data.selfSignOut;
    },
  };
}
