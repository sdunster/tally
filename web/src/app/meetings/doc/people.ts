import { useEffect, useState } from "react";
import { fetchQuery, graphql } from "react-relay";

import type { Party } from "../parties";
import type { MeetingSession } from "../session";
import type { peopleQuery } from "./__generated__/peopleQuery.graphql";

/**
 * The unit's members and contacts, for completing a name as it is typed. Empty until
 * they load, so writing never waits for them.
 */
export function usePeople({
  environment,
  unitId,
}: MeetingSession): readonly Party[] {
  const [people, setPeople] = useState<readonly Party[]>([]);
  useEffect(() => {
    const reading = fetchQuery<peopleQuery>(
      environment,
      graphql`
        query peopleQuery($unitId: ID!) {
          tallyLocation(id: $unitId) {
            members {
              personId
              name
            }
            sharedContacts {
              id
              name
            }
          }
        }
      `,
      { unitId },
    ).subscribe({
      next: ({ tallyLocation: { members, sharedContacts } }) =>
        setPeople([
          ...members.map((m) => ({
            kind: "MEMBER",
            id: m.personId,
            name: m.name,
          })),
          ...sharedContacts.map((c) => ({
            kind: "CONTACT",
            id: c.id,
            name: c.name,
          })),
        ]),
      // Any name can still be typed, and the owner picker loads its own.
      error: () => {},
    });
    return () => reading.unsubscribe();
  }, [environment, unitId]);
  return people;
}
