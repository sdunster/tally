import { GraphQLRequestError, type GraphQLRequest } from '@/api/graphql';

import { REGISTRY } from './registry';
import {
  CursorExpiredError,
  instanceScope,
  ScopeForbiddenError,
  type FetchRecords,
  type RecordPage,
  type ScopeInfo,
  type StoredRecord,
  type SyncType,
} from './types';

type PageResponse = Record<string, unknown> & {
  removed: { type: SyncType; id: string }[];
  nextCursor: string;
  hasMore: boolean;
  snapshotComplete: boolean;
};

// The query for a set of types: only their fields are asked for.
export function recordsQuery(types: SyncType[]): string {
  const selections = types.map((t) => `${REGISTRY[t].field} { ${REGISTRY[t].fields} }`).join(' ');
  return `query TallySyncRecords($scope: ID!, $types: [SyncType!]!, $cursor: String, $limit: Int) {
    syncRecords(scope: $scope, types: $types, cursor: $cursor, limit: $limit) {
      ${selections} removed { type id } nextCursor hasMore snapshotComplete
    }
  }`;
}

export function createFetchRecords(request: GraphQLRequest): FetchRecords {
  return async ({ scope, types, cursor, limit }) => {
    let data: { syncRecords: PageResponse };
    try {
      data = await request(recordsQuery(types), { scope, types, cursor, limit });
    } catch (e) {
      if (e instanceof GraphQLRequestError && e.code === 'CURSOR_EXPIRED') throw new CursorExpiredError(e.message);
      if (e instanceof GraphQLRequestError && e.code === 'FORBIDDEN') throw new ScopeForbiddenError(e.message);
      throw e;
    }
    return toPage(data.syncRecords, types);
  };
}

export function toPage(page: PageResponse, types: SyncType[]): RecordPage {
  const records: StoredRecord[] = [];
  for (const type of types) {
    const list = page[REGISTRY[type].field];
    if (!Array.isArray(list)) throw new Error('Unexpected response from syncRecords');
    for (const data of list as { id: string }[]) records.push({ type, id: data.id, data });
  }
  return {
    records,
    removed: page.removed,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
    snapshotComplete: page.snapshotComplete,
  };
}

// The scopes to keep: each unit the user belongs to, and each of their instances.
export type FetchScopes = () => Promise<ScopeInfo[]>;

export function createFetchScopes(request: GraphQLRequest): FetchScopes {
  return async () => {
    const data = await request<{
      tallyViewer: { locations: { id: string; name: string; instanceId: string }[]; memberLocationIds: string[] };
    }>('query TallyOfflineScopes { tallyViewer { locations { id name instanceId } memberLocationIds } }');
    const member = new Set(data.tallyViewer.memberLocationIds);
    const units = data.tallyViewer.locations.filter((l) => member.has(l.id));
    const scopes: ScopeInfo[] = units.map((u) => ({ scope: u.id, name: u.name }));
    for (const instanceId of new Set(units.map((u) => u.instanceId))) {
      scopes.push({ scope: instanceScope(instanceId), name: 'Statewide' });
    }
    return scopes;
  };
}
