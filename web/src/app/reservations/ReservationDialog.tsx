import { useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link, Navigate } from "react-router";

import Dialog from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import type { Party } from "../meetings/parties";
import DeleteButton from "../tasks/DeleteButton";
import type { ReservationDialog_footer$key } from "./__generated__/ReservationDialog_footer.graphql";
import type { ReservationDialogDeleteMutation } from "./__generated__/ReservationDialogDeleteMutation.graphql";
import type { ReservationDialogNewQuery } from "./__generated__/ReservationDialogNewQuery.graphql";
import type { ReservationDialogQuery } from "./__generated__/ReservationDialogQuery.graphql";
import { unlistReservation } from "./listing";
import ReservationEditor from "./ReservationEditor";

interface Props {
  unitId: string;
  /** What the page's reservations were read with; see listing.ts. */
  endingAfter: number;
  me: Party | null;
  /** It was saved or cancelled; what to say about that. */
  onDone: (message: string) => void;
}

/** One reservation to read or change, or a new one when there is no `reservationId`. */
export default function ReservationDialog({
  reservationId,
  onClose,
  ...props
}: Props & { reservationId: string | null; onClose: () => void }) {
  return (
    <Dialog
      title={reservationId ? "Reservation" : "Reserve equipment"}
      onClose={onClose}
    >
      {reservationId ? (
        <Existing reservationId={reservationId} {...props} />
      ) : (
        <New {...props} />
      )}
    </Dialog>
  );
}

function New(props: Props) {
  const { tallyLocation } =
    useRetryableLazyLoadQuery<ReservationDialogNewQuery>(
      graphql`
        query ReservationDialogNewQuery($unitId: ID!) {
          tallyLocation(id: $unitId) {
            ...ReservationEditor_unit
          }
        }
      `,
      { unitId: props.unitId },
      { fetchPolicy: "network-only" },
    );
  return (
    <ReservationEditor unit={tallyLocation} reservation={null} {...props} />
  );
}

function Existing({
  reservationId,
  ...props
}: Props & { reservationId: string }) {
  const [reads, setReads] = useState(0);
  const { equipmentReservation: reservation, tallyLocation } =
    useRetryableLazyLoadQuery<ReservationDialogQuery>(
      graphql`
        query ReservationDialogQuery($unitId: ID!, $id: ID!) {
          tallyLocation(id: $unitId) {
            ...ReservationEditor_unit
          }
          equipmentReservation(id: $id) {
            locationId
            ...ReservationEditor_reservation
            ...ReservationDialog_footer
          }
        }
      `,
      { unitId: props.unitId, id: reservationId },
      { fetchPolicy: "network-only", fetchKey: reads },
    );

  if (!reservation)
    return <p className="m-0">This reservation has been cancelled.</p>;
  // A link to it from somewhere else.
  if (reservation.locationId !== props.unitId)
    return (
      <Navigate
        to={`/app/u/${reservation.locationId}/reservations?reservation=${reservationId}`}
        replace
      />
    );
  return (
    <>
      <ReservationEditor
        key={reads}
        unit={tallyLocation}
        reservation={reservation}
        onReload={() => setReads((n) => n + 1)}
        {...props}
      />
      <Footer reservation={reservation} {...props} />
    </>
  );
}

function Footer({
  reservation: reservationKey,
  unitId,
  endingAfter,
  onDone,
}: Props & { reservation: ReservationDialog_footer$key }) {
  const reservation = useFragment(
    graphql`
      fragment ReservationDialog_footer on EquipmentReservation {
        id
        equipment {
          name
        }
        createdBy
        updatedBy
      }
    `,
    reservationKey,
  );
  const environment = useRelayEnvironment();
  const [problem, setProblem] = useState<string | null>(null);
  const name =
    reservation.equipment.map((e) => e.name).join(", ") || "Deleted equipment";

  const remove = async () => {
    setProblem(null);
    try {
      await mutate<ReservationDialogDeleteMutation>(
        environment,
        graphql`
          mutation ReservationDialogDeleteMutation($id: ID!) {
            deleteEquipmentReservation(id: $id)
          }
        `,
        { id: reservation.id },
        {
          updater: (store) =>
            unlistReservation(store, unitId, endingAfter, reservation.id),
        },
      );
      onDone("Reservation cancelled.");
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const history = new URLSearchParams({
    entity: reservation.id,
    label: name,
    etype: "equipment_reservation",
  });
  return (
    <footer className="mt-6 border-t border-line-faint pt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
        {reservation.createdBy && <span>Made by {reservation.createdBy}</span>}
        {reservation.updatedBy && (
          <span>Last changed by {reservation.updatedBy}</span>
        )}
        <Link
          to={`/app/u/${unitId}/audit?${history}`}
          className="text-navy underline"
        >
          History
        </Link>
        <div className="ml-auto text-base">
          <DeleteButton
            name={`reservation of ${name}`}
            verb="Cancel"
            noun="reservation"
            question="It goes for everyone at the unit."
            onDelete={remove}
          />
        </div>
      </div>
      {problem && (
        <p role="alert" className="mb-0 text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
    </footer>
  );
}
