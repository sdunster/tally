import type { GraphQLRequest } from '@/api/graphql';

import type { AvailabilityApi, AvailabilityData, AvailabilityEntry } from './types';

const ENTRY = 'personId name isMine date day night note updatedAt';

// The Availability API (`TallyLocation.availability`, `setMyAvailability`, `requestAvailability`).
export function createAvailabilityApi(request: GraphQLRequest): AvailabilityApi {
  return {
    async load(locationId, from, to) {
      const data = await request<{
        tallyLocation: Omit<AvailabilityData, 'entries'> & { availability: AvailabilityEntry[] };
      }>(
        `query TallyAvailability($locationId: ID!, $from: String!, $to: String!) {
          tallyLocation(id: $locationId) {
            viewerIsAdmin
            members { personId name }
            availability(from: $from, to: $to) { ${ENTRY} }
          }
        }`,
        { locationId, from, to },
      );
      const { members, availability, viewerIsAdmin } = data.tallyLocation;
      return { members, entries: availability, viewerIsAdmin };
    },

    async setMine(locationId, date, answer) {
      const data = await request<{ setMyAvailability: AvailabilityEntry }>(
        `mutation TallySetMyAvailability(
          $locationId: ID!, $date: String!, $day: AvailabilityStatus, $night: AvailabilityStatus, $note: String
        ) {
          setMyAvailability(locationId: $locationId, date: $date, day: $day, night: $night, note: $note) { ${ENTRY} }
        }`,
        { locationId, date, ...answer },
      );
      return data.setMyAvailability;
    },

    async request(locationId, date) {
      const data = await request<{ requestAvailability: number }>(
        `mutation TallyRequestAvailability($locationId: ID!, $date: String!) {
          requestAvailability(locationId: $locationId, date: $date)
        }`,
        { locationId, date },
      );
      return data.requestAvailability;
    },
  };
}
