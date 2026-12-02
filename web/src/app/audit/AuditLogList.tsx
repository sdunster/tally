import { graphql, usePaginationFragment } from "react-relay";

import { Muted } from "../../components/ui/Muted";
import type { AuditLogList_query$key } from "./__generated__/AuditLogList_query.graphql";
import type { AuditLogListPaginationQuery } from "./__generated__/AuditLogListPaginationQuery.graphql";
import AuditEventRow from "./AuditEventRow";

const dayFormat = new Intl.DateTimeFormat("en-AU", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** The changes, newest first, under a heading for each day, loading more on demand. */
export default function AuditLogList({
  query: queryKey,
  onShowHistory,
}: {
  query: AuditLogList_query$key;
  onShowHistory?: (entityId: string, label: string, entityType: string) => void;
}) {
  const { data, loadNext, hasNext, isLoadingNext } = usePaginationFragment<
    AuditLogListPaginationQuery,
    AuditLogList_query$key
  >(
    graphql`
      fragment AuditLogList_query on QueryRoot
      @refetchable(queryName: "AuditLogListPaginationQuery")
      @argumentDefinitions(
        unitId: { type: "ID!" }
        count: { type: "Int", defaultValue: 50 }
        cursor: { type: "String" }
        entityTypes: { type: "[String!]" }
        personId: { type: "ID" }
        entityId: { type: "ID" }
      ) {
        tallyLocation(id: $unitId) {
          activity(
            first: $count
            after: $cursor
            entityTypes: $entityTypes
            personId: $personId
            entityId: $entityId
          )
            @connection(
              key: "AuditLogList_activity"
              filters: ["entityTypes", "personId", "entityId"]
            ) {
            edges {
              node {
                id
                at
                ...AuditEventRow_event
              }
            }
          }
        }
      }
    `,
    queryKey,
  );
  const nodes = data.tallyLocation.activity.edges.map((e) => e.node);

  if (nodes.length === 0) {
    return <Muted className="py-8 text-center">Nothing has changed yet.</Muted>;
  }

  const days: { day: string; events: typeof nodes }[] = [];
  for (const node of nodes) {
    const day = dayFormat.format(new Date(node.at * 1000));
    if (days.at(-1)?.day !== day) days.push({ day, events: [] });
    days.at(-1)!.events.push(node);
  }

  return (
    <div className="flex flex-col gap-6">
      {days.map(({ day, events }) => (
        <section key={day}>
          <h2 className="m-0 mb-1 text-sm font-semibold tracking-wide text-ink-muted uppercase">
            {day}
          </h2>
          <ul className="m-0 list-none p-0">
            {events.map((e) => (
              <AuditEventRow
                key={e.id}
                event={e}
                onShowHistory={onShowHistory}
              />
            ))}
          </ul>
        </section>
      ))}
      {hasNext && (
        <button
          type="button"
          disabled={isLoadingNext}
          onClick={() => loadNext(50)}
          className="mx-auto cursor-pointer rounded-full border border-navy/30 px-5 py-2 text-navy hover:bg-navy/5 disabled:cursor-default disabled:opacity-60"
        >
          {isLoadingNext ? "Loading…" : "Show older changes"}
        </button>
      )}
    </div>
  );
}
