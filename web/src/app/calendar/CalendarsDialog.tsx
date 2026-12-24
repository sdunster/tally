import { useState, type FormEvent } from "react";
import { graphql, useRelayEnvironment } from "react-relay";

import Dialog from "../../components/ui/Dialog";
import { Muted } from "../../components/ui/Muted";
import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import { cn } from "../../lib/tw";
import { field, primaryButton, quietButton } from "../meetings/styles";
import DeleteButton from "../tasks/DeleteButton";
import type { CalendarsDialogCreateMutation } from "./__generated__/CalendarsDialogCreateMutation.graphql";
import type { CalendarsDialogDeleteMutation } from "./__generated__/CalendarsDialogDeleteMutation.graphql";
import type { CalendarsDialogUpdateMutation } from "./__generated__/CalendarsDialogUpdateMutation.graphql";
import { CALENDAR_COLORS, colorHex, type CalendarColor } from "./colors";
import type { Calendar } from "./items";
import { addCalendar, removeCalendar } from "./store";

const MAX_NAME = 100;

/** Add, rename, recolour and delete the unit's calendars. */
export default function CalendarsDialog({
  unitId,
  calendars,
  onChanged,
  onClose,
}: {
  unitId: string;
  calendars: readonly Calendar[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const environment = useRelayEnvironment();
  const [name, setName] = useState("");
  // Until one is chosen, the first that no calendar has.
  const [chosen, setColor] = useState<CalendarColor | null>(null);
  const color =
    chosen ??
    CALENDAR_COLORS.find((p) => !calendars.some((c) => c.color === p.value))
      ?.value ??
    "BLUE";
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Resolves to whether it worked. */
  const run = async (change: () => Promise<unknown>) => {
    setProblem(null);
    setBusy(true);
    try {
      await change();
      onChanged();
      return true;
    } catch (error) {
      setProblem(errorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    const added = await run(() =>
      mutate<CalendarsDialogCreateMutation>(
        environment,

        graphql`
          mutation CalendarsDialogCreateMutation(
            $unitId: ID!
            $name: String!
            $color: CalendarColor!
          ) {
            createCalendar(locationId: $unitId, name: $name, color: $color) {
              id
              name
              color
            }
          }
        `,

        { unitId, name: name.trim(), color },
        {
          updater: (store) =>
            addCalendar(store, unitId, store.getRootField("createCalendar")),
        },
      ),
    );
    if (added) {
      setName("");
      setColor(null);
    }
  };

  const update = (id: string, change: { name: string; color: CalendarColor }) =>
    run(() =>
      mutate<CalendarsDialogUpdateMutation>(
        environment,

        graphql`
          mutation CalendarsDialogUpdateMutation(
            $id: ID!
            $name: String
            $color: CalendarColor
          ) {
            updateCalendar(id: $id, name: $name, color: $color) {
              name
              color
            }
          }
        `,

        { id, ...change },
      ),
    );

  const remove = (id: string) =>
    run(() =>
      mutate<CalendarsDialogDeleteMutation>(
        environment,
        graphql`
          mutation CalendarsDialogDeleteMutation($id: ID!) {
            deleteCalendar(id: $id)
          }
        `,
        { id },
        { updater: (store) => removeCalendar(store, unitId, id) },
      ),
    );

  return (
    <Dialog title="Calendars" onClose={onClose}>
      <Muted className="mt-0 mb-4">
        Calendars group the unit’s events, each in its own colour. Events in no
        calendar only show under Everything.
      </Muted>
      <form onSubmit={add} className="mb-4 flex flex-col gap-3">
        <div className="flex gap-2">
          <input
            className={field}
            aria-label="New calendar name"
            placeholder="New calendar, e.g. Training"
            value={name}
            maxLength={MAX_NAME}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="submit"
            disabled={!name.trim() || busy}
            className={primaryButton}
          >
            Add
          </button>
        </div>
        <Colors value={color} onChange={setColor} />
      </form>
      {problem && (
        <p role="alert" className="text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
      {calendars.length === 0 && <Muted>No calendars yet.</Muted>}
      <ul className="m-0 list-none p-0">
        {calendars.map((c) => (
          <CalendarRow
            key={c.id}
            calendar={c}
            busy={busy}
            onUpdate={(change) => update(c.id, change)}
            onDelete={() => remove(c.id)}
          />
        ))}
      </ul>
    </Dialog>
  );
}

function CalendarRow({
  calendar,
  busy,
  onUpdate,
  onDelete,
}: {
  calendar: Calendar;
  busy: boolean;
  onUpdate: (change: {
    name: string;
    color: CalendarColor;
  }) => Promise<boolean>;
  onDelete: () => Promise<unknown>;
}) {
  // Null when it isn't being changed.
  const [draft, setDraft] = useState<{
    name: string;
    color: CalendarColor;
  } | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const name = draft.name.trim() || calendar.name;
    if (name === calendar.name && draft.color === calendar.color)
      return setDraft(null);
    if (await onUpdate({ name, color: draft.color })) setDraft(null);
  };

  return (
    <li className="border-b border-line-faint py-2 last:border-b-0">
      {draft === null ? (
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden
            className="size-4 shrink-0 rounded-full"
            style={{ backgroundColor: colorHex(calendar.color) }}
          />
          <span className="min-w-0 flex-1 wrap-break-word">
            {calendar.name}
          </span>
          <button
            type="button"
            aria-label={`Edit ${calendar.name}`}
            className={quietButton}
            onClick={() =>
              setDraft({
                name: calendar.name,
                color: calendar.color as CalendarColor,
              })
            }
          >
            Edit
          </button>
          <DeleteButton
            name={calendar.name}
            question="Its events stay, in no calendar."
            disabled={busy}
            onDelete={onDelete}
          />
        </div>
      ) : (
        <form onSubmit={save} className="flex flex-col gap-3">
          <div className="flex gap-2">
            <input
              autoFocus
              className={field}
              aria-label={`New name for ${calendar.name}`}
              value={draft.name}
              maxLength={MAX_NAME}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <button type="submit" disabled={busy} className={primaryButton}>
              Save
            </button>
            <button
              type="button"
              className={quietButton}
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
          </div>
          <Colors
            value={draft.color}
            onChange={(color) => setDraft({ ...draft, color })}
          />
        </form>
      )}
    </li>
  );
}

function Colors({
  value,
  onChange,
}: {
  value: CalendarColor;
  onChange: (color: CalendarColor) => void;
}) {
  return (
    <div role="group" aria-label="Colour" className="flex flex-wrap gap-2">
      {CALENDAR_COLORS.map((c) => (
        <button
          key={c.value}
          type="button"
          aria-label={c.label}
          title={c.label}
          aria-pressed={c.value === value}
          onClick={() => onChange(c.value)}
          className={cn(
            "size-7 cursor-pointer rounded-full",
            c.value === value &&
              "outline-2 outline-offset-2 outline-ink-strong",
          )}
          style={{ backgroundColor: c.hex }}
        />
      ))}
    </div>
  );
}
