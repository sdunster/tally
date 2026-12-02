import { graphql } from "react-relay";
import { Link, useParams, useSearchParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import NotFound from "../NotFound";
import type { AuditLogPageQuery } from "./__generated__/AuditLogPageQuery.graphql";
import AuditLogList from "./AuditLogList";
import { TYPE_FILTERS, typeNoun } from "./format";

const selectClass =
  "rounded-lg border border-black/15 bg-surface px-3 py-2 text-ink dark:border-white/15";

/**
 * A unit's audit log: every change to its shared tools, newest first. The filters live
 * in the URL (`type`, `person`, and `entity` for one record's history), so a filtered
 * view can be linked to, reloaded, and shown on a projector.
 */
export default function AuditLogPage() {
  const { unitId = "" } = useParams();
  const { locations } = useViewer();
  const unit = locations.find((l) => l.id === unitId);
  if (!unit) return <NotFound />;
  return <AuditLog unitId={unitId} />;
}

function AuditLog({ unitId }: { unitId: string }) {
  const [params, setParams] = useSearchParams();
  const typeKey = params.get("type") ?? "";
  const personId = params.get("person") || null;
  const entityId = params.get("entity") || null;
  const entityTypes =
    TYPE_FILTERS.find((f) => f.key === typeKey)?.types ?? null;

  const data = useRetryableLazyLoadQuery<AuditLogPageQuery>(
    graphql`
      query AuditLogPageQuery(
        $unitId: ID!
        $entityTypes: [String!]
        $personId: ID
        $entityId: ID
      ) {
        tallyLocation(id: $unitId) {
          name
          members {
            personId
            name
          }
        }
        ...AuditLogList_query
          @arguments(
            unitId: $unitId
            entityTypes: $entityTypes
            personId: $personId
            entityId: $entityId
          )
      }
    `,
    { unitId, entityTypes, personId, entityId },
  );

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };
  const showHistory = (id: string, label: string, entityType: string) =>
    update({ entity: id, label, etype: entityType, type: null, person: null });

  const members = [...data.tallyLocation.members].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {data.tallyLocation.name}
        </Link>
      </nav>
      <h1 className="m-0 font-title text-3xl text-navy">Audit log</h1>
      <Muted className="mt-1 mb-6">
        Every change to the unit's shared tools, newest first. Everyone in the
        unit can see it.
      </Muted>

      {entityId ? (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl bg-brand/10 px-4 py-3">
          <span>
            Every change to the {typeNoun(params.get("etype") ?? "")}{" "}
            <strong>{params.get("label") || "record"}</strong>
          </span>
          <button
            type="button"
            className="ml-auto cursor-pointer border-0 bg-transparent p-0 text-navy underline"
            onClick={() => update({ entity: null, label: null, etype: null })}
          >
            Show everything
          </button>
        </div>
      ) : (
        <div className="mb-6 flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            What
            <select
              className={selectClass}
              value={typeKey}
              onChange={(e) => update({ type: e.target.value || null })}
            >
              <option value="">Everything</option>
              {TYPE_FILTERS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            Who
            <select
              className={selectClass}
              value={personId ?? ""}
              onChange={(e) => update({ person: e.target.value || null })}
            >
              <option value="">Anyone</option>
              {members.map((m) => (
                <option key={m.personId} value={m.personId}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <AuditLogList
        query={data}
        onShowHistory={entityId ? undefined : showHistory}
      />
    </div>
  );
}
