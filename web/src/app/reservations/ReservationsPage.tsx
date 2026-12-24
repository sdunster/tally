import { useState } from "react";
import { graphql } from "react-relay";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import Message from "../meetings/Message";
import type { Party } from "../meetings/parties";
import { useMessage } from "../meetings/screen";
import { primaryButton } from "../meetings/styles";
import NotFound from "../NotFound";
import SopBanner from "../photos/SopBanner";
import { useRefresh } from "../tasks/useRefresh";
import type { ReservationsPageQuery } from "./__generated__/ReservationsPageQuery.graphql";
import ReservationDialog from "./ReservationDialog";
import ReservationList from "./ReservationList";
import Timeline from "./Timeline";
import { timelineDays } from "./layout";
import { useMinute } from "./useMinute";

const reservationsQuery = graphql`
  query ReservationsPageQuery(
    $unitId: ID!
    $instanceId: ID!
    $endingAfter: Int!
  ) {
    tallyViewer(instanceId: $instanceId) {
      member {
        id
        name
      }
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
      equipmentReservations(endingAfter: $endingAfter) {
        ...ReservationList_reservations
        ...Timeline_reservations
      }
    }
  }
`;

/**
 * A unit's equipment reservations, as in the app's Reservations. What is shown is in the
 * URL (`view`, and `reservation` for the one open, or `new`), so it can be linked to and
 * reloaded.
 */
export default function ReservationsPage() {
  const { unitId = "" } = useParams();
  const { locations } = useViewer();
  const unit = locations.find((l) => l.id === unitId);
  if (!unit) return <NotFound />;
  return <Reservations key={unitId} unit={unit} />;
}

function Reservations({
  unit,
}: {
  unit: { id: string; name: string; instanceId: string };
}) {
  const unitId = unit.id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [message, say] = useMessage();
  const now = useMinute();
  // Both views show what this reads, which is as far back as the timeline goes. It stays
  // as it was if the day changes while this is open: that only reads a little more.
  const [endingAfter] = useState(() => timelineDays(new Date())[0]);

  const variables = { unitId, instanceId: unit.instanceId, endingAfter };
  const { tallyLocation, tallyViewer } =
    useRetryableLazyLoadQuery<ReservationsPageQuery>(
      reservationsQuery,
      variables,
      { fetchPolicy: "store-and-network" },
    );
  const changed = useRefresh<ReservationsPageQuery>(
    reservationsQuery,
    variables,
  );

  const timeline = params.get("view") === "timeline";
  const reservationId = params.get("reservation");
  /** The page's address, with only what is given being different. */
  const showing = (next: { timeline?: boolean; reservation?: string } = {}) => {
    const query = new URLSearchParams();
    if (next.timeline ?? timeline) query.set("view", "timeline");
    if (next.reservation) query.set("reservation", next.reservation);
    return { search: query.toString() };
  };
  const close = () => void navigate(showing());

  const me: Party | null = tallyViewer.member
    ? { kind: "MEMBER", ...tallyViewer.member }
    : null;
  const sop = tallyLocation.sopNotes.find(
    (s) => s.place === "RESERVATIONS",
  )?.note;
  const View = timeline ? Timeline : ReservationList;

  return (
    <div className={cn("mx-auto max-w-5xl", timeline && "max-w-none")}>
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {unit.name}
        </Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="m-0 font-title text-3xl text-navy">Reservations</h1>
        <Link
          to={showing({ reservation: "new" })}
          className={`${primaryButton} ml-auto no-underline`}
        >
          Reserve equipment
        </Link>
      </div>
      {sop && <SopBanner id={sop.id} title={sop.title} content={sop.content} />}
      <nav aria-label="View" className="mb-4 flex gap-6 border-b border-line">
        {[
          { name: "List", timeline: false },
          { name: "Timeline", timeline: true },
        ].map((view) => (
          <Link
            key={view.name}
            to={showing({ timeline: view.timeline })}
            aria-current={view.timeline === timeline ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 border-transparent px-1 py-2 text-ink-muted no-underline hover:text-ink",
              view.timeline === timeline &&
                "border-navy font-semibold text-navy",
            )}
          >
            {view.name}
          </Link>
        ))}
      </nav>
      <View
        reservations={tallyLocation.equipmentReservations}
        now={now}
        to={(reservation) => showing({ reservation })}
      />
      {reservationId && (
        <ReservationDialog
          key={reservationId}
          reservationId={reservationId === "new" ? null : reservationId}
          unitId={unitId}
          endingAfter={endingAfter}
          me={me}
          onDone={(text) => {
            say(text);
            changed();
            close();
          }}
          onClose={close}
        />
      )}
      <Message text={message} />
    </div>
  );
}
