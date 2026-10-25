import type { GraphQLRequest } from '@/api/graphql';

import type { Unit, UnitsApi } from './types';

export function createUnitsApi(request: GraphQLRequest): UnitsApi {
  return {
    async units() {
      const data = await request<{
        tallyViewer: { locations: Unit[]; homeLocationId: string; isSuper: boolean };
      }>('query TallyUnits { tallyViewer { locations { id name } homeLocationId isSuper } }');
      return {
        units: [...data.tallyViewer.locations].sort((a, b) => a.name.localeCompare(b.name)),
        homeUnitId: data.tallyViewer.homeLocationId,
        isSuper: data.tallyViewer.isSuper,
      };
    },
  };
}
