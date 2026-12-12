import { useState } from "react";
import { graphql, useFragment } from "react-relay";

import type { ReservationRow_reservation$key } from "./__generated__/ReservationRow_reservation.graphql";
import LinkedRow from "./LinkedRow";
import ReservationForm from "./ReservationForm";
import { outlineButton } from "./styles";
import { rangeText } from "./time";

/** An equipment reservation on a topic. */
export default function ReservationRow({
  reservation: reservationKey,
  topicId,
}: {
  reservation: ReservationRow_reservation$key;
  topicId: string;
}) {
  const reservation = useFragment(
    graphql`
      fragment ReservationRow_reservation on EquipmentReservation {
        id
        startTime
        endTime
        reservedFor
        equipment {
          name
        }
      }
    `,
    reservationKey,
  );
  const [editing, setEditing] = useState(false);
  return (
    <LinkedRow
      kind="Reservation"
      field="reservationIds"
      id={reservation.id}
      topicId={topicId}
    >
      <span>
        {reservation.equipment.map((e) => e.name).join(", ") ||
          "Deleted equipment"}
      </span>
      <span className="text-base text-ink-muted">
        {rangeText(reservation.startTime, reservation.endTime)}
        {reservation.reservedFor && `, for ${reservation.reservedFor}`}
      </span>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={`${outlineButton} py-0.5 text-base opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
      >
        Edit
      </button>
      {editing && (
        <ReservationForm
          reservationId={reservation.id}
          onClose={() => setEditing(false)}
        />
      )}
    </LinkedRow>
  );
}
