import { useState, type FormEvent, type ReactNode } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";

import { mutate } from "../../lib/mutate";
import { errorText, isConflict } from "../../lib/relayErrors";
import EquipmentChoice from "../meetings/EquipmentChoice";
import {
  hasParty,
  partyInput,
  partyKey,
  toggleParty,
  type Party,
} from "../meetings/parties";
import { UnitPartyPicker } from "../meetings/PartyPicker";
import { field, label, outlineButton, primaryButton } from "../meetings/styles";
import { fromInput, nextHour, rangeText, toInput } from "../meetings/time";
import { useOverlaps } from "../meetings/useOverlaps";
import { sameParties } from "../tasks/assignees";
import type { ReservationEditor_reservation$key } from "./__generated__/ReservationEditor_reservation.graphql";
import type { ReservationEditor_unit$key } from "./__generated__/ReservationEditor_unit.graphql";
import type { ReservationEditorCreateMutation } from "./__generated__/ReservationEditorCreateMutation.graphql";
import type { ReservationEditorUpdateMutation } from "./__generated__/ReservationEditorUpdateMutation.graphql";
import { listReservation, rangeProblem } from "./listing";

/** The API's limit. */
const MAX_FOR = 20;

/** The form for a new reservation (no `reservation`), or to change one. */
export default function ReservationEditor({
  unit: unitKey,
  reservation: reservationKey,
  unitId,
  endingAfter,
  me,
  onDone,
  onReload,
}: {
  unit: ReservationEditor_unit$key;
  reservation: ReservationEditor_reservation$key | null;
  unitId: string;
  /** What the page's reservations were read with; see listing.ts. */
  endingAfter: number;
  me: Party | null;
  onDone: (message: string) => void;
  /** Read the reservation again and start over from that. */
  onReload?: () => void;
}) {
  const { equipment } = useFragment(
    // Read by EquipmentChoice.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment ReservationEditor_unit on TallyLocation {
        equipment {
          id
          name
          status
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    unitKey,
  );
  const latest = useFragment(
    // Some are read by sameParties.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment ReservationEditor_reservation on EquipmentReservation {
        id
        version
        startTime
        endTime
        equipmentIds
        reservedForMemberIds
        reservedForParties {
          kind
          id
          name
        }
        description
      }
    `,
    /* eslint-enable relay/unused-fields */
    reservationKey,
  );
  // As it was when the form was filled in. The page behind this is read again meanwhile,
  // and saving over a version that was never shown here would undo someone's change.
  const [reservation] = useState(latest);
  const environment = useRelayEnvironment();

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
    reservation?.reservedForParties ?? (me ? [me] : []),
  );
  const [choosing, setChoosing] = useState(false);
  const [description, setDescription] = useState(
    reservation?.description ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const startTime = fromInput(start);
  const endTime = fromInput(end);
  const overlaps = useOverlaps(
    unitId,
    equipmentIds,
    startTime,
    endTime,
    reservation?.id ?? null,
  );
  // Unchanged, they are left out, so that a member deleted since stays on it, and
  // changing someone else's never makes it yours: to the API, nobody means you.
  const sameFor =
    !!reservation && sameParties(parties, reservation.reservedForParties);
  // Deleted equipment stays on it until the rest is changed to do without.
  const missing = equipmentIds.filter(
    (id) => !equipment.some((e) => e.id === id),
  );

  const moveStart = (next: string) => {
    const to = fromInput(next);
    if (startTime !== null && to !== null && endTime !== null)
      setEnd(toInput(endTime + to - startTime));
    setStart(next);
  };

  const toggle = (p: Party) =>
    setParties((now) =>
      hasParty(now, p) || now.length < MAX_FOR ? toggleParty(now, p) : now,
    );

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (equipmentIds.length === 0) return setProblem("Choose some equipment.");
    const moved =
      startTime !== reservation?.startTime || endTime !== reservation?.endTime;
    const wrong = rangeProblem(startTime, endTime, new Date(), moved);
    if (wrong || startTime === null || endTime === null)
      return setProblem(wrong);
    setBusy(true);
    setProblem(null);
    setConflict(false);
    const input = {
      equipmentIds,
      description: description.trim(),
      reservedForParties: sameFor ? undefined : parties.map(partyInput),
    };
    try {
      if (reservation) {
        await mutate<ReservationEditorUpdateMutation>(
          environment,
          graphql`
            mutation ReservationEditorUpdateMutation(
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
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...ReservationList_reservations
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...Timeline_reservations
              }
            }
          `,
          {
            id: reservation.id,
            expectedVersion: reservation.version,
            ...input,
            // Left alone they aren't sent: the API refuses ones that are over.
            ...(moved ? { startTime, endTime } : {}),
          },
        );
        onDone("Reservation saved.");
      } else {
        await mutate<ReservationEditorCreateMutation>(
          environment,
          graphql`
            mutation ReservationEditorCreateMutation(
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
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...ReservationList_reservations
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...Timeline_reservations
              }
            }
          `,
          { unitId, startTime, endTime, ...input },
          {
            updater: (store) =>
              listReservation(
                store,
                unitId,
                endingAfter,
                store.getRootField("createEquipmentReservation"),
              ),
          },
        );
        onDone("Equipment reserved.");
      }
    } catch (error) {
      setConflict(isConflict(error));
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  const verb = reservation ? "Save" : "Reserve";
  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-1 p-0 text-sm text-ink-muted">Equipment</legend>
        {equipment.length === 0 ? (
          <p className="m-0">
            This unit has no equipment yet. Add it under Equipment in the Tally
            app first.
          </p>
        ) : (
          <EquipmentChoice
            equipment={equipment}
            selected={equipmentIds}
            onChange={setEquipmentIds}
          />
        )}
        {missing.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
            Also {missing.length} piece{missing.length === 1 ? "" : "s"} of
            equipment deleted since.
            <button
              type="button"
              className={`${outlineButton} py-0.5`}
              onClick={() =>
                setEquipmentIds((ids) =>
                  ids.filter((id) => !missing.includes(id)),
                )
              }
            >
              Remove
            </button>
          </div>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Starts
          <input
            type="datetime-local"
            required
            className={field}
            value={start}
            onChange={(e) => moveStart(e.target.value)}
          />
        </label>
        <label className={label}>
          Ends
          <input
            type="datetime-local"
            required
            className={field}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      </div>

      {overlaps.length > 0 && (
        <div role="status" className="rounded-lg bg-brand/10 px-3 py-2">
          <strong>
            This overlaps{" "}
            {overlaps.length === 1
              ? "another reservation"
              : `${overlaps.length} other reservations`}
          </strong>
          <ul className="my-1 pl-5">
            {overlaps.map((o) => (
              <li key={o.id}>
                {o.equipment.map((i) => i.name).join(", ") ||
                  "Deleted equipment"}
                , {rangeText(o.startTime, o.endTime)}, for {o.reservedFor}
              </li>
            ))}
          </ul>
          You can still {verb.toLowerCase()} it. Check with them first.
        </div>
      )}

      <Section title="For">
        {parties.length > 0 && (
          <ul className="m-0 mb-2 flex list-none flex-wrap gap-2 p-0">
            {parties.map((p) => (
              <li
                key={partyKey(p)}
                className="flex max-w-full items-center rounded-full bg-surface-sunken pl-3"
              >
                <span className="truncate">{p.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => toggle(p)}
                  className="size-8 shrink-0 cursor-pointer rounded-full text-lg/none text-ink-muted hover:text-ink"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-expanded={choosing}
            className={outlineButton}
            onClick={() => setChoosing((c) => !c)}
          >
            {choosing ? "Done" : "Add someone"}
          </button>
          {me && !hasParty(parties, me) && (
            <button
              type="button"
              disabled={parties.length >= MAX_FOR}
              className={outlineButton}
              onClick={() => toggle(me)}
            >
              Add me
            </button>
          )}
        </div>
        {choosing && (
          <div
            className="mt-3"
            onKeyDown={(e) => {
              // Enter in its search picks someone, and mustn't also save this.
              if (e.key === "Enter" && e.target instanceof HTMLInputElement)
                e.preventDefault();
            }}
          >
            <UnitPartyPicker
              unitId={unitId}
              selected={parties}
              onPick={toggle}
            />
          </div>
        )}
        <p className="mt-1.5 mb-0 text-sm text-ink-muted">
          {parties.length >= MAX_FOR
            ? `A reservation can be for at most ${MAX_FOR}.`
            : parties.length > 0
              ? "Members you add are told it’s for them. Type any name to add someone else."
              : sameFor && reservation.reservedForMemberIds.length > 0
                ? "The members it was for have since been deleted."
                : "With nobody added, it’s for you."}
        </p>
      </Section>

      <label className={label}>
        Details
        <textarea
          rows={3}
          className={field}
          placeholder="What it’s for, where it’s going, who to call…"
          value={description}
          maxLength={5000}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>

      <div className="flex flex-wrap items-center justify-end gap-4">
        {problem && (
          <p
            role="alert"
            className="m-0 basis-full text-red-700 dark:text-red-400"
          >
            {problem}
          </p>
        )}
        {conflict && onReload && (
          <button type="button" className={outlineButton} onClick={onReload}>
            Discard mine and show the latest
          </button>
        )}
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? "Saving…" : overlaps.length > 0 ? `${verb} anyway` : verb}
        </button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="m-0 mb-1 text-sm font-normal text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}
