import { Suspense, useState, type ReactNode } from "react";
import { graphql, useFragment } from "react-relay";
import { Link, useLocation, useNavigate, useParams } from "react-router";

import LoadingIndicator from "../../components/LoadingIndicator";
import RelayErrorBoundary from "../../components/RelayErrorBoundary";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import { formatDateTime } from "../audit/format";
import UnitPage from "../documents/UnitPage";
import Message from "../meetings/Message";
import { useMessage } from "../meetings/screen";
import StatusPill from "../meetings/StatusPill";
import { outlineButton, primaryButton } from "../meetings/styles";
import SopBanner from "../photos/SopBanner";
import { linkItems } from "../tasks/attachments";
import { LinkRows } from "../tasks/TaskLinks";
import { PhotoStrip } from "../tasks/TaskPhotos";
import { useRefresh } from "../tasks/useRefresh";
import type { EquipmentPage_equipment$key } from "./__generated__/EquipmentPage_equipment.graphql";
import type {
  EquipmentPageQuery,
  EquipmentPageQuery$data,
} from "./__generated__/EquipmentPageQuery.graphql";
import type { EquipmentPageStowageQuery } from "./__generated__/EquipmentPageStowageQuery.graphql";
import type { Fault } from "./fixTask";
import FixTaskDialog from "./FixTaskDialog";
import { dayOf, logTitle, needsFixing, typeLabel } from "./kinds";
import { readPolicy } from "./listing";
import LogDialog from "./LogDialog";
import NotHere from "./NotHere";
import { placesText } from "./places";

const pageQuery = graphql`
  query EquipmentPageQuery($id: ID!, $unitId: ID!) @throwOnFieldError {
    equipment(id: $id) {
      locationId
      ...EquipmentPage_equipment
    }
    tallyLocation(id: $unitId) {
      sopNotes {
        place
        note {
          id
          title
          content
        }
      }
    }
  }
`;

/** One piece of equipment: its status, details and log. */
export default function EquipmentPage() {
  const { equipmentId = "" } = useParams();
  return (
    <UnitPage>
      {(unit) => <Loaded key={equipmentId} id={equipmentId} unitId={unit.id} />}
    </UnitPage>
  );
}

function Loaded({ id, unitId }: { id: string; unitId: string }) {
  const [fetchPolicy] = useState(readPolicy);
  const { equipment, tallyLocation } =
    useRetryableLazyLoadQuery<EquipmentPageQuery>(
      pageQuery,
      { id, unitId },
      { fetchPolicy },
    );
  const changed = useRefresh<EquipmentPageQuery>(pageQuery, { id, unitId });
  if (equipment?.locationId !== unitId) return <NotHere unitId={unitId} />;
  return (
    <Item
      equipment={equipment}
      unitId={unitId}
      borrowing={
        tallyLocation.sopNotes.find((s) => s.place === "EQUIPMENT_BORROWING")
          ?.note
      }
      onChanged={changed}
    />
  );
}

export type SopNote =
  EquipmentPageQuery$data["tallyLocation"]["sopNotes"][number]["note"];

function Item({
  equipment,
  unitId,
  borrowing,
  onChanged,
}: {
  equipment: EquipmentPage_equipment$key;
  unitId: string;
  borrowing: SopNote | undefined;
  onChanged: () => void;
}) {
  const e = useFragment(
    // Some are read by linkItems and PhotoStrip.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment EquipmentPage_equipment on Equipment {
        id
        name
        type
        description
        status
        statusChangedAt
        lastCheckedAt
        createdBy
        createdAt
        photos {
          id
          thumbUrl: url(variant: THUMB)
          fullUrl: url(variant: FULL)
        }
        noteIds
        notes {
          id
          title
        }
        documentIds
        documents {
          id
          title
          kind
        }
        log {
          id
          kind
          previousStatus
          status
          comment
          createdAt
          createdBy
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    equipment,
  );
  const navigate = useNavigate();
  // Added just now in a status that needs fixing: see EquipmentFormPages.
  const { state } = useLocation() as { state: { fault?: Fault } | null };
  const [fault, setFault] = useState(state?.fault ?? null);
  const [logging, setLogging] = useState<"status" | "check" | null>(null);
  const [message, say] = useMessage();
  const base = `/app/u/${unitId}/equipment`;
  const links = linkItems(e);

  const closeFault = () => {
    setFault(null);
    // So that going back or reloading doesn't offer it again.
    if (state?.fault) void navigate(".", { replace: true, state: null });
  };

  return (
    <article className="mx-auto max-w-5xl">
      <nav className="mb-2 text-sm">
        <Link to={base} className="text-ink-muted no-underline hover:underline">
          Equipment
        </Link>
      </nav>
      <div className="flex flex-wrap items-start gap-2">
        <h1 className="m-0 mr-auto min-w-0 font-title text-3xl wrap-break-word text-navy">
          {e.name}
        </h1>
        <Link
          to={`${base}/${e.id}/edit`}
          className={cn(outlineButton, "no-underline")}
        >
          Edit
        </Link>
      </div>
      <p className="mt-1 mb-0 text-ink-muted">{typeLabel(e.type)}</p>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line-faint bg-surface-raised px-5 py-4">
        <div className="mr-auto flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-lg font-semibold">
            <StatusPill status={e.status} />
          </span>
          <span className="text-ink-muted">
            {e.log.some((l) => l.previousStatus) ? "Since" : "Added"}{" "}
            {dayOf(e.statusChangedAt)},{" "}
            {e.lastCheckedAt == null
              ? "not checked yet"
              : `last checked ${dayOf(e.lastCheckedAt)}`}
          </span>
        </div>
        <button
          type="button"
          className={cn(outlineButton, "bg-surface")}
          onClick={() => setLogging("check")}
        >
          I’ve checked it
        </button>
        <button
          type="button"
          className={cn(primaryButton, "border border-navy py-1.5")}
          onClick={() => setLogging("status")}
        >
          Change status
        </button>
      </div>

      <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          {e.status === "BORROWED" && borrowing && (
            <SopBanner
              id={borrowing.id}
              title={borrowing.title}
              content={borrowing.content}
            />
          )}
          {e.description && (
            <p className="m-0 text-lg/relaxed wrap-break-word whitespace-pre-wrap">
              {e.description}
            </p>
          )}
          {/* On its own, as it looks through everything the unit has stowed. */}
          <RelayErrorBoundary canRetry>
            <Suspense fallback={<LoadingIndicator />}>
              <Stowage id={e.id} unitId={unitId} />
            </Suspense>
          </RelayErrorBoundary>
          {e.photos.length > 0 && (
            <Section title="Photos">
              <PhotoStrip photos={e.photos.map((p) => ({ ...p, key: p.id }))} />
            </Section>
          )}
          {links.some((l) => l.title !== null) && (
            <Section title="Notes and documents">
              <LinkRows links={links} />
            </Section>
          )}
        </div>
        <div className="min-w-0">
          <Section title="Log">
            <ol className="m-0 list-none p-0">
              {e.log.map((l) => (
                <li
                  key={l.id}
                  className="border-b border-line-faint py-3 last:border-b-0"
                >
                  <p className="m-0 font-semibold">{logTitle(l)}</p>
                  {l.comment && (
                    <p className="m-0 wrap-break-word whitespace-pre-wrap">
                      {l.comment}
                    </p>
                  )}
                  <p className="m-0 text-sm text-ink-muted">
                    {[l.createdBy, formatDateTime(l.createdAt)]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </div>

      <footer className="mt-8 border-t border-line-faint pt-3 text-sm text-ink-muted">
        Added {formatDateTime(e.createdAt)}
        {e.createdBy && ` by ${e.createdBy}`}.{" "}
        <Link
          to={`/app/u/${unitId}/audit?${new URLSearchParams({ entity: e.id, label: e.name, etype: "equipment" })}`}
          className="text-navy underline"
        >
          Change history
        </Link>
      </footer>

      {logging && (
        <LogDialog
          mode={logging}
          id={e.id}
          name={e.name}
          status={e.status}
          borrowing={borrowing}
          onClose={() => setLogging(null)}
          onSaved={(saved) => {
            setLogging(null);
            onChanged();
            say(logging === "check" ? "Check logged." : "Status changed.");
            if (logging === "status" && needsFixing(saved.status))
              setFault(saved);
          }}
        />
      )}
      {fault && (
        <FixTaskDialog
          item={e}
          fault={fault}
          unitId={unitId}
          onDone={(text) => {
            say(text);
            closeFault();
          }}
          onClose={closeFault}
        />
      )}
      <Message text={message} />
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="m-0 mb-2 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Where it is stowed, and what is stowed on it. Nothing for most equipment. */
function Stowage({ id, unitId }: { id: string; unitId: string }) {
  const { equipment } = useRetryableLazyLoadQuery<EquipmentPageStowageQuery>(
    graphql`
      query EquipmentPageStowageQuery($id: ID!) @throwOnFieldError {
        equipment(id: $id) {
          stowedItems {
            id
          }
          stowedIn {
            id
            # Read by placesText.
            # eslint-disable-next-line relay/unused-fields
            places {
              locker
              shelf
            }
            vehicle {
              id
              name
            }
          }
        }
      }
    `,
    { id },
    { fetchPolicy: "store-and-network" },
  );
  const count = equipment?.stowedItems.length ?? 0;
  const stowedIn = equipment?.stowedIn;
  const base = `/app/u/${unitId}/equipment`;
  if (!count && !stowedIn?.vehicle) return null;
  return (
    <>
      {stowedIn?.vehicle && (
        <Section title="Stowed in">
          <Link
            to={`${base}/${stowedIn.vehicle.id}/stowage?item=${stowedIn.id}`}
            className="text-navy underline"
          >
            {stowedIn.vehicle.name}, {placesText(stowedIn.places)}
          </Link>
        </Section>
      )}
      {count > 0 && (
        <Section title="Stowed equipment">
          <Link to={`${base}/${id}/stowage`} className="text-navy underline">
            {count === 1 ? "1 item" : `${count.toLocaleString("en-AU")} items`},
            by locker
          </Link>
        </Section>
      )}
    </>
  );
}
