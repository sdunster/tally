import { useState } from "react";
import { graphql, useFragment } from "react-relay";
import { Link, useSearchParams } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import UnitPage from "../documents/UnitPage";
import { STATUSES, statusLabel } from "../meetings/equipmentStatus";
import StatusPill from "../meetings/StatusPill";
import { field, primaryButton } from "../meetings/styles";
import SopBanner from "../photos/SopBanner";
import { useRefresh } from "../tasks/useRefresh";
import type { EquipmentListPage_row$key } from "./__generated__/EquipmentListPage_row.graphql";
import type { EquipmentListPageQuery } from "./__generated__/EquipmentListPageQuery.graphql";
import { dayOf, TYPES, typeLabel, typePlural } from "./kinds";
import { byName, countBy, matchesSearch, readPolicy } from "./listing";

const listQuery = graphql`
  query EquipmentListPageQuery($unitId: ID!) @throwOnFieldError {
    tallyLocation(id: $unitId) {
      sopNotes {
        place
        note {
          id
          title
          content
        }
      }
      equipment {
        id
        name
        description
        type
        status
        ...EquipmentListPage_row
      }
    }
  }
`;

/**
 * A unit's equipment register, as in the app's Equipment. The type and status shown are in
 * the URL (`type`, `status`).
 */
export default function EquipmentListPage() {
  return (
    <UnitPage>
      {(unit) => <Register key={unit.id} unitId={unit.id} name={unit.name} />}
    </UnitPage>
  );
}

function Register({ unitId, name }: { unitId: string; name: string }) {
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const [fetchPolicy] = useState(readPolicy);
  const { tallyLocation } = useRetryableLazyLoadQuery<EquipmentListPageQuery>(
    listQuery,
    { unitId },
    { fetchPolicy },
  );
  useRefresh<EquipmentListPageQuery>(listQuery, { unitId });

  const type = params.get("type");
  const status = params.get("status");
  /** This page showing another type or status; null for all of them. */
  const showing = (next: { type?: string | null; status?: string | null }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ type, status, ...next }))
      if (value) query.set(key, value);
    return { search: query.toString() };
  };

  const all = tallyLocation.equipment;
  const types = countBy(all, (e) => e.type);
  const ofType = type ? all.filter((e) => e.type === type) : all;
  const statuses = countBy(ofType, (e) => e.status);
  const shown = ofType
    .filter((e) => (!status || e.status === status) && matchesSearch(e, search))
    .sort(byName);
  const sop = tallyLocation.sopNotes.find((s) => s.place === "EQUIPMENT")?.note;

  // In the usual order, then any this page doesn't know. The one being shown stays, even
  // when the last of it has gone.
  const inOrder = (
    known: readonly { value: string }[],
    counts: Map<string, number>,
    current: string | null,
  ) =>
    [...new Set([...known.map((k) => k.value), ...counts.keys()])].filter(
      (v) => counts.has(v) || v === current,
    );

  return (
    <div className="mx-auto max-w-5xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {name}
        </Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="m-0 font-title text-3xl text-navy">Equipment</h1>
        <Link
          to={`/app/u/${unitId}/equipment/new`}
          className={`${primaryButton} ml-auto no-underline`}
        >
          Add equipment
        </Link>
      </div>
      {sop && <SopBanner id={sop.id} title={sop.title} content={sop.content} />}

      <div className="flex flex-col gap-6 md:flex-row md:gap-8">
        <nav aria-label="Types" className="md:w-52 md:shrink-0">
          <ul className="m-0 flex list-none flex-wrap gap-1 p-0 md:flex-col">
            <TypeLink
              to={showing({ type: null })}
              name="All equipment"
              count={all.length}
              current={!type}
            />
            {inOrder(TYPES, types, type).map((t) => (
              <TypeLink
                key={t}
                to={showing({ type: t })}
                name={typePlural(t)}
                count={types.get(t) ?? 0}
                current={t === type}
              />
            ))}
          </ul>
        </nav>
        <div className="min-w-0 flex-1">
          <input
            type="search"
            aria-label="Search by name or description"
            placeholder="Search by name or description"
            className={field}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <nav aria-label="Status" className="mt-3">
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0 text-sm">
              {[null, ...inOrder(STATUSES, statuses, status)].map((s) => (
                <li key={s ?? ""}>
                  <Link
                    to={showing({ status: s })}
                    aria-current={s === status ? "page" : undefined}
                    className={cn(
                      "block rounded-full border border-line px-3 py-1 text-ink no-underline hover:border-line-strong hover:bg-surface-raised",
                      s === status &&
                        "border-navy bg-navy text-white hover:border-navy hover:bg-navy dark:text-neutral-900",
                    )}
                  >
                    {s ? statusLabel(s) : "Any status"}{" "}
                    <span className="opacity-75">
                      {s ? (statuses.get(s) ?? 0) : ofType.length}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {shown.length === 0 ? (
            <Muted className="py-8 text-center">
              {all.length === 0
                ? "No equipment yet. Add the unit’s vehicles, radios and tools to keep track of them."
                : search.trim()
                  ? `No equipment here matches “${search.trim()}”.`
                  : "No equipment here."}
            </Muted>
          ) : (
            <ul className="m-0 mt-2 list-none p-0">
              {shown.map((e) => (
                <Row key={e.id} equipment={e} unitId={unitId} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function TypeLink({
  to,
  name,
  count,
  current,
}: {
  to: { search: string };
  name: string;
  count: number;
  current: boolean;
}) {
  return (
    <li>
      <Link
        to={to}
        aria-current={current ? "page" : undefined}
        className={cn(
          "flex items-baseline gap-2 rounded-lg px-3 py-1.5 text-ink no-underline hover:bg-surface-raised",
          current && "bg-surface-sunken font-semibold hover:bg-surface-sunken",
        )}
      >
        {name}
        <span className="ml-auto text-sm font-normal text-ink-muted">
          {count}
        </span>
      </Link>
    </li>
  );
}

function Row({
  equipment,
  unitId,
}: {
  equipment: EquipmentListPage_row$key;
  unitId: string;
}) {
  const e = useFragment(
    graphql`
      fragment EquipmentListPage_row on Equipment {
        id
        name
        description
        type
        status
        lastCheckedAt
      }
    `,
    equipment,
  );
  return (
    <li className="border-b border-line-faint last:border-b-0">
      <Link
        to={`/app/u/${unitId}/equipment/${e.id}`}
        className="flex items-center gap-4 rounded-lg px-3 py-3 text-ink no-underline hover:bg-surface-raised"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-lg/snug font-semibold wrap-break-word">
            {e.name}
          </span>
          {e.description && (
            <span className="block truncate">{e.description}</span>
          )}
          <span className="block text-sm text-ink-muted">
            {typeLabel(e.type)}
            {e.lastCheckedAt != null && ` · Checked ${dayOf(e.lastCheckedAt)}`}
          </span>
        </span>
        <StatusPill status={e.status} />
      </Link>
    </li>
  );
}
