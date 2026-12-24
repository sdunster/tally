import { useEffect, useState, type FormEvent } from "react";
import { fetchQuery, graphql } from "react-relay";

import { Popover } from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import type {
  ReservationFormConflictsQuery,
  ReservationFormConflictsQuery$data,
} from "./__generated__/ReservationFormConflictsQuery.graphql";
import type { ReservationFormCreateMutation } from "./__generated__/ReservationFormCreateMutation.graphql";
import type {
  ReservationFormQuery,
  ReservationFormQuery$data,
} from "./__generated__/ReservationFormQuery.graphql";
import type { ReservationFormUpdateMutation } from "./__generated__/ReservationFormUpdateMutation.graphql";
import { useMeeting, type MeetingTools } from "./MeetingContext";
import {
  matches,
  partyInput,
  partyNames,
  toggleParty,
  type Party,
} from "./parties";
import { UnitPartyPicker } from "./PartyPicker";
import type { MeetingSession } from "./session";
import StatusPill from "./StatusPill";
import { field, label, outlineButton, primaryButton } from "./styles";
import { fromInput, nextHour, rangeText, toInput } from "./time";

interface Props {
  reservationId: string | null;
  onSaved?: (id: string, name: string) => void;
  onClose: () => void;
  session: Session;
  run: MeetingTools["run"];
}

/** What it needs of a meeting, for using it outside one. */
export type Session = Pick<MeetingSession, "unitId" | "environment" | "mutate">;

/** Reserve equipment, or (with `reservationId`) change a reservation. */
export default function ReservationForm({
  reservationId = null,
  onSaved,
  onClose,
}: Pick<Props, "onSaved" | "onClose"> & { reservationId?: string | null }) {
  const { session, run } = useMeeting();
  return (
    <Popover
      keeps
      title={reservationId ? "Edit reservation" : "New reservation"}
      onClose={onClose}
    >
      <ReservationEditor
        session={session}
        run={run}
        reservationId={reservationId}
        onSaved={onSaved}
        onClose={onClose}
      />
    </Popover>
  );
}

/** The form itself, to put in any dialog. */
export function ReservationEditor(props: Props) {
  const data = useRetryableLazyLoadQuery<ReservationFormQuery>(
    // The parties' fields are read by the functions in parties.ts.
    /* eslint-disable relay/unused-fields */
    graphql`
      query ReservationFormQuery($unitId: ID!, $id: ID!, $editing: Boolean!) {
        tallyLocation(id: $unitId) {
          equipment {
            id
            name
            status
          }
        }
        equipmentReservation(id: $id) @include(if: $editing) {
          id
          startTime
          endTime
          equipmentIds
          description
          version
          reservedForParties {
            kind
            id
            name
          }
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    {
      unitId: props.session.unitId,
      id: props.reservationId ?? "",
      editing: props.reservationId !== null,
    },
    { fetchPolicy: "network-only" },
  );
  if (props.reservationId && !data.equipmentReservation)
    return <p className="m-0">This reservation has been cancelled.</p>;
  return (
    <Fields
      {...props}
      reservation={data.equipmentReservation ?? null}
      equipment={data.tallyLocation.equipment}
    />
  );
}

function Fields({
  reservation,
  equipment,
  onSaved,
  onClose,
  session,
  run,
}: Props & {
  reservation: NonNullable<
    ReservationFormQuery$data["equipmentReservation"]
  > | null;
  equipment: ReservationFormQuery$data["tallyLocation"]["equipment"];
}) {
  const [equipmentIds, setEquipmentIds] = useState<readonly string[]>(
    reservation?.equipmentIds ?? [],
  );
  const [start, setStart] = useState(() =>
    toInput(reservation?.startTime ?? nextHour()),
  );
  const [end, setEnd] = useState(() =>
    toInput(reservation?.endTime ?? nextHour() + 2 * 3600),
  );
  const [parties, setParties] = useState<readonly Party[]>(
    reservation?.reservedForParties ?? [],
  );
  const [choosing, setChoosing] = useState(false);
  const [description, setDescription] = useState(
    reservation?.description ?? "",
  );
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const startTime = fromInput(start);
  const endTime = fromInput(end);
  const overlaps = useOverlaps(
    session,
    equipmentIds,
    startTime,
    endTime,
    reservation?.id ?? null,
  );

  const moveStart = (next: string) => {
    const to = fromInput(next);
    if (startTime !== null && to !== null && endTime !== null)
      setEnd(toInput(endTime + to - startTime));
    setStart(next);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (equipmentIds.length === 0) return setProblem("Choose some equipment.");
    if (startTime === null || endTime === null)
      return setProblem("Choose when it starts and ends.");
    if (endTime <= startTime)
      return setProblem("The end must be after the start.");
    setProblem(null);
    setBusy(true);
    const fields = {
      equipmentIds,
      description: description.trim(),
      // With nobody named it is for whoever saves it, which is the API's rule. Not sent
      // unless changed, so editing someone else's never makes it yours.
      ...(parties === reservation?.reservedForParties
        ? {}
        : { reservedForParties: parties.map(partyInput) }),
    };
    // A time left alone isn't sent: the API refuses one that is already over.
    const moved =
      !reservation ||
      reservation.startTime !== startTime ||
      reservation.endTime !== endTime;
    const name = equipment
      .filter((i) => equipmentIds.includes(i.id))
      .map((i) => i.name)
      .join(", ");
    const worked = await run(async () => {
      if (reservation) {
        await session.mutate<ReservationFormUpdateMutation>(
          graphql`
            mutation ReservationFormUpdateMutation(
              $id: ID!
              $expectedVersion: Int!
              $equipmentIds: [ID!]
              $startTime: Int
              $endTime: Int
              $reservedForParties: [PartyInput!]
              $description: String
            ) {
              updateEquipmentReservation(
                id: $id
                expectedVersion: $expectedVersion
                equipmentIds: $equipmentIds
                startTime: $startTime
                endTime: $endTime
                reservedForParties: $reservedForParties
                description: $description
              ) {
                ...ReservationRow_reservation
              }
            }
          `,
          {
            id: reservation.id,
            expectedVersion: reservation.version,
            ...fields,
            ...(moved ? { startTime, endTime } : {}),
          },
        );
        onSaved?.(reservation.id, name);
      } else {
        const { createEquipmentReservation } =
          await session.mutate<ReservationFormCreateMutation>(
            graphql`
              mutation ReservationFormCreateMutation(
                $unitId: ID!
                $equipmentIds: [ID!]!
                $startTime: Int!
                $endTime: Int!
                $reservedForParties: [PartyInput!]
                $description: String
              ) {
                createEquipmentReservation(
                  locationId: $unitId
                  equipmentIds: $equipmentIds
                  startTime: $startTime
                  endTime: $endTime
                  reservedForParties: $reservedForParties
                  description: $description
                ) {
                  id
                }
              }
            `,
            { unitId: session.unitId, startTime, endTime, ...fields },
          );
        onSaved?.(createEquipmentReservation.id, name);
      }
    });
    if (worked) onClose();
    else setBusy(false);
  };

  const shown = equipment.filter((i) => matches(i.name, query));

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 p-0 text-sm text-ink-muted">Equipment</legend>
        {equipment.length > 8 && (
          <input
            className={field}
            placeholder="Search equipment"
            aria-label="Search equipment"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        )}
        <div className="flex max-h-52 flex-col overflow-y-auto rounded-lg border border-line-faint p-1">
          {shown.map((i) => (
            <label
              key={i.id}
              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-raised"
            >
              <input
                type="checkbox"
                checked={equipmentIds.includes(i.id)}
                onChange={(e) =>
                  setEquipmentIds((ids) =>
                    e.target.checked
                      ? [...ids, i.id]
                      : ids.filter((id) => id !== i.id),
                  )
                }
              />
              {i.name}
              {i.status !== "IN_SERVICE" && (
                <span className="ml-auto">
                  <StatusPill status={i.status} />
                </span>
              )}
            </label>
          ))}
          {shown.length === 0 && (
            <span className="p-2 text-ink-muted">No equipment found.</span>
          )}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Starts
          <input
            type="datetime-local"
            className={field}
            value={start}
            onChange={(e) => moveStart(e.target.value)}
          />
        </label>
        <label className={label}>
          Ends
          <input
            type="datetime-local"
            className={field}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      </div>
      {overlaps.length > 0 && (
        <div className="rounded-lg bg-brand/10 px-3 py-2">
          Already reserved then. You can still save this.
          <ul className="mt-1 mb-0 pl-5">
            {overlaps.map((o) => (
              <li key={o.id}>
                {o.equipment.map((i) => i.name).join(", ")},{" "}
                {rangeText(o.startTime, o.endTime)}, for {o.reservedFor}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-ink-muted">For</span>
        <span>{partyNames(parties) || "You"}</span>
        <button
          type="button"
          className={`${outlineButton} py-0.5`}
          onClick={() => setChoosing((c) => !c)}
        >
          {choosing ? "Done" : "Change"}
        </button>
      </div>
      {choosing && (
        <UnitPartyPicker
          unitId={session.unitId}
          selected={parties}
          onPick={(p) => setParties((list) => toggleParty(list, p))}
        />
      )}
      <label className={label}>
        Details
        <textarea
          className={field}
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      {problem && (
        <p role="alert" className="m-0 text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className={`${primaryButton} self-end`}
      >
        {reservation ? "Save" : "Reserve"}
      </button>
    </form>
  );
}

type Overlap =
  ReservationFormConflictsQuery$data["tallyLocation"]["equipmentReservationConflicts"][number];

/** The reservations this one would overlap. Allowed, but worth saying. */
function useOverlaps(
  session: Session,
  equipmentIds: readonly string[],
  startTime: number | null,
  endTime: number | null,
  excludeId: string | null,
): readonly Overlap[] {
  const [found, setFound] = useState<{ key: string; list: readonly Overlap[] }>(
    { key: "", list: [] },
  );
  const asking =
    equipmentIds.length > 0 &&
    startTime !== null &&
    endTime !== null &&
    endTime > startTime;
  const key = asking ? `${equipmentIds.join()}@${startTime}-${endTime}` : "";

  useEffect(() => {
    if (!key) return;
    const [ids, range] = key.split("@");
    const [from, to] = range.split("-").map(Number);
    let request: { unsubscribe: () => void } | null = null;
    const timer = setTimeout(() => {
      request = fetchQuery<ReservationFormConflictsQuery>(
        session.environment,
        graphql`
          query ReservationFormConflictsQuery(
            $unitId: ID!
            $equipmentIds: [ID!]!
            $startTime: Int!
            $endTime: Int!
            $excludeId: ID
          ) {
            tallyLocation(id: $unitId) {
              equipmentReservationConflicts(
                equipmentIds: $equipmentIds
                startTime: $startTime
                endTime: $endTime
                excludeId: $excludeId
              ) {
                id
                startTime
                endTime
                reservedFor
                equipment {
                  name
                }
              }
            }
          }
        `,
        {
          unitId: session.unitId,
          equipmentIds: ids.split(","),
          startTime: from,
          endTime: to,
          excludeId,
        },
        { fetchPolicy: "network-only" },
      ).subscribe({
        next: (data) =>
          setFound({
            key,
            list: data.tallyLocation.equipmentReservationConflicts,
          }),
        // Only a warning: saving doesn't wait for it.
        error: () => {},
      });
    }, 300);
    return () => {
      clearTimeout(timer);
      request?.unsubscribe();
    };
  }, [key, excludeId, session]);

  return found.key === key ? found.list : [];
}
