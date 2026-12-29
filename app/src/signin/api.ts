import type { UncheckedGraphQLRequest } from '@/api/graphql';

import type { Unit } from '@/units/types';

import type { QuickPick, SignInApi, SignInCategory, SignInPeriod, SignInStatus } from './types';

const CATEGORY = 'id name enabled groupName shortName icon';
const PERIOD = 'id version startTime endTime';

// SESLogin's self sign-in API (`selfSignInStatus`, `selfSignIn`, `selfSignOut`).
export function createSignInApi(request: UncheckedGraphQLRequest): SignInApi {
  return {
    async status(locationId) {
      const data = await request<{ selfSignInStatus: SignInStatus | null }>(
        `query TallySignInStatus($locationId: ID) {
          selfSignInStatus(locationId: $locationId) {
            person { id firstName lastName }
            location { id name }
            openPeriod { ${PERIOD} }
            whosHere { id name guest startTime isMe }
          }
        }`,
        { locationId },
      );
      return data.selfSignInStatus;
    },

    async quickPick(locationId) {
      const data = await request<{ selfSignInStatus: { quickPick: QuickPick | null } | null }>(
        `query TallyQuickPick($locationId: ID) {
          selfSignInStatus(locationId: $locationId) {
            quickPick {
              personCategories { category { ${CATEGORY} } }
              locationCategories { category { ${CATEGORY} } }
            }
          }
        }`,
        { locationId },
      );
      return data.selfSignInStatus?.quickPick ?? null;
    },

    async categories() {
      const data = await request<{ categories: SignInCategory[] }>(
        `query TallyCategories { categories { ${CATEGORY} } }`,
      );
      return data.categories;
    },

    async signIn(locationId) {
      const data = await request<{ selfSignIn: SignInPeriod }>(
        `mutation TallySignIn($locationId: ID) { selfSignIn(locationId: $locationId) { ${PERIOD} } }`,
        { locationId },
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

    async units() {
      // Only these fields: the self sign-in token is refused anything else on `tallyViewer`.
      const data = await request<{ tallyViewer: { locations: Unit[]; primaryLocationId: string | null } }>(
        'query TallyUnits { tallyViewer { locations { id name } primaryLocationId } }',
      );
      return {
        units: [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name)),
        primaryUnitId: data.tallyViewer.primaryLocationId,
      };
    },
  };
}
