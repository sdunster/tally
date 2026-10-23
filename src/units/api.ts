import type { GraphQLRequest } from '@/api/graphql';

import type { Unit, UnitsApi } from './types';

export function createUnitsApi(request: GraphQLRequest): UnitsApi {
  return {
    async units() {
      const data = await request<{
        user: { locations: Unit[]; person: { locationId: string } | null };
      }>('query TallyUnits { user { locations { id name } person { locationId } } }');
      return {
        units: [...data.user.locations].sort((a, b) => a.name.localeCompare(b.name)),
        homeUnitId: data.user.person?.locationId ?? null,
      };
    },
  };
}
