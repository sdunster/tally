import { graphql } from "react-relay";

// Read by the functions in items.ts. The calendars are the page's, kept up to date by
// reading this again.
/* eslint-disable relay/unused-fields */
export const monthQuery = graphql`
  query monthQuery($unitId: ID!, $from: Int!, $to: Int!) {
    tallyLocation(id: $unitId) {
      calendars {
        id
        name
        color
      }
      calendarEvents(from: $from, to: $to) {
        startTime
        endTime
        startDate
        endDate
        event {
          id
          title
          calendarId
          repeat
        }
      }
      equipmentReservations(endingAfter: $from) {
        id
        startTime
        endTime
        reservedFor
        reservedForParties {
          kind
          id
          name
        }
        reservedForViewer
        equipment {
          name
        }
      }
    }
  }
`;
/* eslint-enable relay/unused-fields */
