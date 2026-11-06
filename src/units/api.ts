import type { GraphQLRequest } from '@/api/graphql';

import type { Unit, UnitsApi } from './types';

export function createUnitsApi(request: GraphQLRequest): UnitsApi {
  return {
    async units() {
      const data = await request<{
        tallyViewer: { locations: Unit[]; primaryLocationId: string; isSuper: boolean };
      }>('query TallyUnits { tallyViewer { locations { id name } primaryLocationId isSuper } }');
      return {
        units: [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name)),
        primaryUnitId: data.tallyViewer.primaryLocationId,
        isSuper: data.tallyViewer.isSuper,
      };
    },
  };
}
