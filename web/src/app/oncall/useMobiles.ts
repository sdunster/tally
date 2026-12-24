import { useEffect, useState } from "react";
import { fetchQuery, graphql, useRelayEnvironment } from "react-relay";

import type { useMobilesQuery } from "./__generated__/useMobilesQuery.graphql";

const NONE: ReadonlyMap<string, string> = new Map();

/**
 * The mobiles the unit's members share with it, by person ID, read again when who is on
 * call (`personIds`) changes. Only the records the app keeps offline have them. The page
 * doesn't wait for this, and does without if it fails: who is on call matters more.
 */
export function useMobiles(
  unitId: string,
  personIds: readonly string[],
): ReadonlyMap<string, string> {
  const environment = useRelayEnvironment();
  const [mobiles, setMobiles] = useState(NONE);
  const key = [...new Set(personIds)].sort().join();

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const read = async () => {
      const found = new Map<string, string>();
      let cursor: string | null = null;
      do {
        const data: useMobilesQuery["response"] | undefined =
          await fetchQuery<useMobilesQuery>(
            environment,
            graphql`
              query useMobilesQuery($unitId: ID!, $cursor: String) {
                syncRecords(
                  scope: $unitId
                  types: [MEMBER]
                  cursor: $cursor
                  limit: 1000
                ) {
                  members {
                    personId
                    mobile
                  }
                  nextCursor
                  snapshotComplete
                }
              }
            `,
            { unitId, cursor },
            { fetchPolicy: "network-only" },
          ).toPromise();
        const page: useMobilesQuery["response"]["syncRecords"] | undefined =
          data?.syncRecords;
        for (const m of page?.members ?? [])
          if (m.mobile) found.set(m.personId, m.mobile);
        // `hasMore` would go on to what changed while this was read.
        cursor = page && !page.snapshotComplete ? page.nextCursor : null;
      } while (cursor && !cancelled);
      if (!cancelled) setMobiles(found);
    };
    read().catch((error) => console.warn("Couldn't read mobiles", error));
    return () => {
      cancelled = true;
    };
  }, [environment, unitId, key]);

  return mobiles;
}
