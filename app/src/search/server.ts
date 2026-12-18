import type { GraphQLRequest } from '@/api/graphql';

import type { Excerpt } from './db';

// What the API's `search` finds: what isn't kept on the phone.
export type ServerType = 'TASK' | 'CALENDAR_EVENT' | 'RESERVATION' | 'MEETING' | 'AGENDA_ITEM';

export const SERVER_TYPES: ServerType[] = ['TASK', 'CALENDAR_EVENT', 'RESERVATION', 'MEETING', 'AGENDA_ITEM'];

// Mirrors the API's `SearchResult`. Times are Unix seconds, dates `YYYY-MM-DD`.
export type ServerResult = {
  type: ServerType;
  id: string;
  locationId: string;
  title: string;
  // A task's list, an event's calendar, who a reservation is for, a topic's meeting.
  context: string | null;
  excerpt: Excerpt | null;
  // Completed, finished or over.
  done: boolean;
  startTime: number | null;
  endTime: number | null;
  startDate: string | null;
  endDate: string | null;
  dueDate: string | null;
  completedAt: number | null;
  meetingId: string | null;
};

export type ServerGroup = {
  type: ServerType;
  results: ServerResult[];
  // There are more than these.
  more: boolean;
  // A unit had more than the server searches, so older ones weren't.
  truncated: boolean;
};

export type SearchApi = {
  search(locationIds: string[], text: string, types: ServerType[], limit: number): Promise<ServerGroup[]>;
};

const QUERY = `query TallySearch($locationIds: [ID!]!, $text: String!, $types: [SearchType!], $limit: Int) {
  search(locationIds: $locationIds, text: $text, types: $types, limit: $limit) {
    groups {
      type more truncated
      results {
        type id locationId title context excerpt { text matched } done
        startTime endTime startDate endDate dueDate completedAt meetingId
      }
    }
  }
}`;

type Response = {
  search: {
    groups: (Omit<ServerGroup, 'results'> & {
      results: (Omit<ServerResult, 'excerpt'> & { excerpt: { text: string; matched: boolean }[] | null })[];
    })[];
  };
};

// The API's `search`.
export function createSearchApi(request: GraphQLRequest): SearchApi {
  return {
    async search(locationIds, text, types, limit) {
      const data = await request<Response>(QUERY, { locationIds, text, types, limit });
      return data.search.groups.map((g) => ({
        ...g,
        results: g.results.map((r) => ({
          ...r,
          excerpt: r.excerpt?.map((p) => ({ text: p.text, match: p.matched })) ?? null,
        })),
      }));
    },
  };
}

// Whether the server would search `text`: it needs two letters or digits.
export function searchable(text: string): boolean {
  return (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 2;
}
