import { useEffect, useState } from "react";
import { fetchQuery, graphql, useRelayEnvironment } from "react-relay";

import type {
  useOverlapsQuery,
  useOverlapsQuery$data,
} from "./__generated__/useOverlapsQuery.graphql";

export type Overlap =
  useOverlapsQuery$data["tallyLocation"]["equipmentReservationConflicts"][number];

/**
 * The unit's reservations that one with these details would overlap, asked for a moment
 * after they last changed. Allowed, but worth saying.
 */
export function useOverlaps(
  unitId: string,
  equipmentIds: readonly string[],
  startTime: number | null,
  endTime: number | null,
  /** The reservation being changed. */
  excludeId: string | null,
): readonly Overlap[] {
  const environment = useRelayEnvironment();
  const [found, setFound] = useState<{ key: string; list: readonly Overlap[] }>(
    { key: "", list: [] },
  );
  const asking =
    equipmentIds.length > 0 &&
    startTime !== null &&
    endTime !== null &&
    endTime > startTime;
  const key = asking ? `${equipmentIds.join()}@${startTime}-${endTime}` : "";

  useEffect(() => {
    if (!key) return;
    const [ids, range] = key.split("@");
    const [from, to] = range.split("-").map(Number);
    let request: { unsubscribe: () => void } | null = null;
    const timer = setTimeout(() => {
      request = fetchQuery<useOverlapsQuery>(
        environment,
        // Read by the forms that warn of them.
        /* eslint-disable relay/unused-fields */
        graphql`
          query useOverlapsQuery(
            $unitId: ID!
            $equipmentIds: [ID!]!
            $startTime: Int!
            $endTime: Int!
            $excludeId: ID
          ) {
            tallyLocation(id: $unitId) {
              equipmentReservationConflicts(
                equipmentIds: $equipmentIds
                startTime: $startTime
                endTime: $endTime
                excludeId: $excludeId
              ) {
                id
                startTime
                endTime
                reservedFor
                equipment {
                  name
                }
              }
            }
          }
        `,
        /* eslint-enable relay/unused-fields */
        {
          unitId,
          equipmentIds: ids.split(","),
          startTime: from,
          endTime: to,
          excludeId,
        },
        { fetchPolicy: "network-only" },
      ).subscribe({
        next: (data) =>
          setFound({
            key,
            list: data.tallyLocation.equipmentReservationConflicts,
          }),
        // Only a warning: saving doesn't wait for it.
        error: () => {},
      });
    }, 300);
    return () => {
      clearTimeout(timer);
      request?.unsubscribe();
    };
  }, [key, excludeId, environment, unitId]);

  return found.key === key ? found.list : [];
}
