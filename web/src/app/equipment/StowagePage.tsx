import { useEffect, useRef, useState } from "react";
import { graphql } from "react-relay";
import { Link, useParams, useSearchParams } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import UnitPage from "../documents/UnitPage";
import StatusPill from "../meetings/StatusPill";
import { field } from "../meetings/styles";
import type { StowagePageQuery } from "./__generated__/StowagePageQuery.graphql";
import NotHere from "./NotHere";
import { byPlace, categoryLabel, matchesStowed } from "./places";

/**
 * Everything stowed on a vehicle, by locker. `item` in the URL is one to go to, as when it
 * was opened from the item itself.
 */
export default function StowagePage() {
  const { equipmentId = "" } = useParams();
  return (
    <UnitPage>
      {(unit) => (
        <Stowage key={equipmentId} id={equipmentId} unitId={unit.id} />
      )}
    </UnitPage>
  );
}

function Stowage({ id, unitId }: { id: string; unitId: string }) {
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const { equipment, tallyLocation } =
    useRetryableLazyLoadQuery<StowagePageQuery>(
      graphql`
        query StowagePageQuery($id: ID!, $unitId: ID!) @throwOnFieldError {
          equipment(id: $id) {
            name
            locationId
            stowedItems {
              id
              name
              category
              notes
              # Read by byPlace.
              # eslint-disable-next-line relay/unused-fields
              places {
                locker
                shelf
                quantity
              }
              equipmentId
            }
          }
          tallyLocation(id: $unitId) {
            equipment {
              id
              status
            }
          }
        }
      `,
      { id, unitId },
      { fetchPolicy: "store-and-network" },
    );

  const opened = params.get("item");
  const target = useRef<HTMLUListElement>(null);
  useEffect(() => {
    target.current
      ?.querySelector("[data-opened]")
      ?.scrollIntoView({ block: "center" });
  }, []);

  if (equipment?.locationId !== unitId) return <NotHere unitId={unitId} />;
  const base = `/app/u/${unitId}/equipment`;
  const items = equipment.stowedItems;
  const groups = byPlace(items.filter((i) => matchesStowed(i, search.trim())));
  // What the unit tracks on its own, by ID; what was deleted since isn't here.
  const tracked = new Map(tallyLocation.equipment.map((e) => [e.id, e.status]));

  return (
    <div className="mx-auto max-w-5xl">
      <nav className="mb-2 text-sm text-ink-muted">
        <Link to={base} className="text-ink-muted no-underline hover:underline">
          Equipment
        </Link>
        {" / "}
        <Link
          to={`${base}/${id}`}
          className="text-ink-muted no-underline hover:underline"
        >
          {equipment.name}
        </Link>
      </nav>
      <h1 className="m-0 mb-6 font-title text-3xl wrap-break-word text-navy">
        {equipment.name} stowage
      </h1>
      <input
        type="search"
        aria-label="Filter by item or locker"
        placeholder="Filter by item or locker"
        className={field}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {groups.length === 0 && (
        <Muted className="py-8 text-center">
          {items.length > 0
            ? `Nothing here matches “${search.trim()}”.`
            : "Nothing is listed as stowed here."}
        </Muted>
      )}
      <ul
        ref={target}
        className="m-0 mt-6 list-none gap-8 p-0 md:columns-2 lg:columns-3"
      >
        {groups.map((g) => (
          <li key={g.key} className="mb-6">
            <h2 className="m-0 break-after-avoid border-b border-line pb-1 text-lg font-semibold">
              {g.title}
            </h2>
            <ul className="m-0 list-none p-0">
              {g.entries.map(({ item, quantity }, i) => {
                const status = item.equipmentId
                  ? tracked.get(item.equipmentId)
                  : undefined;
                return (
                  <li
                    key={`${item.id} ${i}`}
                    data-opened={item.id === opened || undefined}
                    className={cn(
                      "flex break-inside-avoid items-start gap-3 border-b border-line-faint px-2 py-2",
                      item.id === opened && "rounded-lg bg-brand/15",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      {status ? (
                        <Link
                          to={`${base}/${item.equipmentId}`}
                          className="wrap-break-word text-navy underline"
                        >
                          {item.name}
                        </Link>
                      ) : (
                        <span className="wrap-break-word">{item.name}</span>
                      )}
                      {item.category && (
                        <Muted className="m-0 text-sm">
                          {categoryLabel(item.category)}
                        </Muted>
                      )}
                      {item.notes && (
                        <Muted className="m-0 text-sm wrap-break-word whitespace-pre-wrap">
                          {item.notes}
                        </Muted>
                      )}
                      {status && (
                        <span className="text-sm">
                          <StatusPill status={status} />
                        </span>
                      )}
                    </div>
                    {quantity != null && (
                      <span className="shrink-0 font-semibold">
                        <span className="sr-only">Quantity </span>
                        <span aria-hidden>×</span>
                        {quantity.toLocaleString("en-AU")}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
