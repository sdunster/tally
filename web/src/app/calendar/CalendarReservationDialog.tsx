import { useMemo } from "react";
import { graphql, useRelayEnvironment } from "react-relay";
import { Link, Navigate } from "react-router";

import Dialog from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import { ReservationEditor, type Session } from "../meetings/ReservationForm";
import DeleteButton from "../tasks/DeleteButton";
import type { CalendarReservationDialogCancelMutation } from "./__generated__/CalendarReservationDialogCancelMutation.graphql";
import type { CalendarReservationDialogQuery } from "./__generated__/CalendarReservationDialogQuery.graphql";
import type { daysWindow } from "./items";
import { removeReservation } from "./store";

interface Props {
  reservationId: string;
  unitId: string;
  /** The days being shown, which a cancelled one is taken from. */
  window: ReturnType<typeof daysWindow>;
  say: (message: string) => void;
  onSaved: () => void;
  onCancelled: () => void;
  onClose: () => void;
}

/** A reservation of equipment, to read, change or cancel. */
export default function CalendarReservationDialog(props: Props) {
  return (
    <Dialog title="Reservation" onClose={props.onClose}>
      <Existing {...props} />
    </Dialog>
  );
}

function Existing({
  reservationId: id,
  unitId,
  window,
  say,
  onSaved,
  onCancelled,
  onClose,
}: Props) {
  const environment = useRelayEnvironment();
  const session = useMemo<Session>(
    () => ({
      unitId,
      mutate: (mutation, variables, config) =>
        mutate(environment, mutation, variables, config),
    }),
    [unitId, environment],
  );
  const { equipmentReservation: reservation } =
    useRetryableLazyLoadQuery<CalendarReservationDialogQuery>(
      graphql`
        query CalendarReservationDialogQuery($id: ID!) {
          equipmentReservation(id: $id) {
            locationId
            createdBy
            equipment {
              name
            }
          }
        }
      `,
      { id },
      { fetchPolicy: "network-only" },
    );
  if (!reservation)
    return <p className="m-0">This reservation has been cancelled.</p>;
  // A link to it from somewhere else.
  if (reservation.locationId !== unitId)
    return (
      <Navigate
        to={`/app/u/${reservation.locationId}/calendar?reservation=${id}`}
        replace
      />
    );

  const run = async (change: () => Promise<unknown>) => {
    try {
      await change();
      return true;
    } catch (error) {
      say(errorText(error));
      return false;
    }
  };
  const cancel = async () => {
    const worked = await run(() =>
      mutate<CalendarReservationDialogCancelMutation>(
        environment,
        graphql`
          mutation CalendarReservationDialogCancelMutation($id: ID!) {
            deleteEquipmentReservation(id: $id)
          }
        `,
        { id },
        { updater: (store) => removeReservation(store, unitId, window, id) },
      ),
    );
    if (worked) onCancelled();
  };

  const name = reservation.equipment.map((e) => e.name).join(", ");
  const history = new URLSearchParams({
    entity: id,
    label: name,
    etype: "equipment_reservation",
  });
  return (
    <>
      <ReservationEditor
        session={session}
        run={run}
        reservationId={id}
        onSaved={onSaved}
        onClose={onClose}
      />
      <footer className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-faint pt-3 text-sm text-ink-muted">
        {reservation.createdBy && (
          <span>Reserved by {reservation.createdBy}</span>
        )}
        <Link
          to={`/app/u/${unitId}/audit?${history}`}
          className="text-navy underline"
        >
          History
        </Link>
        <div className="ml-auto text-base">
          <DeleteButton
            name="reservation"
            verb="Cancel"
            noun="reservation"
            question="It goes for everyone at the unit."
            onDelete={cancel}
          />
        </div>
      </footer>
    </>
  );
}
