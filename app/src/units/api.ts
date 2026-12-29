import type { GraphQLRequest } from '@/api/graphql';

import type { UnitsApi } from './types';

export function createUnitsApi(request: GraphQLRequest): UnitsApi {
  return {
    async units() {
      const data = await request(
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
