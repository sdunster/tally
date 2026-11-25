import type { GraphQLRequest } from '@/api/graphql';

import type { UnitsApi } from './types';

type Location = { id: string; name: string; viewerIsAdmin: boolean };

export function createUnitsApi(request: GraphQLRequest): UnitsApi {
  return {
    async units() {
      const data = await request<{
        tallyViewer: {
          locations: Location[];
          memberLocationIds: string[];
          primaryLocationId: string;
          isSuper: boolean;
        };
      }>(
        'query TallyUnits { tallyViewer { locations { id name viewerIsAdmin } memberLocationIds primaryLocationId isSuper } }',
      );
      const locations = [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name));
      const memberIds = new Set(data.tallyViewer.memberLocationIds);
      return {
        units: locations.map(({ id, name }) => ({ id, name })),
        memberships: locations
          .filter((l) => memberIds.has(l.id))
          .map(({ id, name, viewerIsAdmin }) => ({ id, name, isAdmin: viewerIsAdmin })),
        primaryUnitId: data.tallyViewer.primaryLocationId,
        isSuper: data.tallyViewer.isSuper,
      };
    },
  };
}
