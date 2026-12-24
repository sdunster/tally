import { useState, type FormEvent } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";

import { mutate } from "../../lib/mutate";
import { errorText, isConflict } from "../../lib/relayErrors";
import { cn } from "../../lib/tw";
import { field, label, outlineButton, primaryButton } from "../meetings/styles";
import {
  addDays,
  firstDay,
  fromInput,
  lastDay,
  toInput,
} from "../meetings/time";
import { changedIds, linkItems, type LinkItem } from "../tasks/attachments";
import TaskLinks from "../tasks/TaskLinks";
import type {
  EventEditor_event$data,
  EventEditor_event$key,
} from "./__generated__/EventEditor_event.graphql";
import type { EventEditorCreateMutation } from "./__generated__/EventEditorCreateMutation.graphql";
import type { EventEditorUpdateMutation } from "./__generated__/EventEditorUpdateMutation.graphql";
import {
  daysBetween,
  defaultStart,
  eventProblem,
  repeatText,
  type Calendar,
  type Repeat,
} from "./items";

const NO_IDS: readonly string[] = [];
const HOUR = 3600;

export interface EventEditorProps {
  event: EventEditor_event$key | null;
  unitId: string;
  /** The day a new event starts on. */
  day: string;
  calendars: readonly Calendar[];
  /** The calendar a new event goes in. */
  calendarId: string | null;
  /** What to say about it, and for a new one the day it is on. */
  onSaved: (message: string, day?: string) => void;
  /** Read the event again and start over from that. */
  onReload?: () => void;
}

/** The form for a new event (no `event`), or to change one: every occurrence of it. */
export default function EventEditor({
  event: eventKey,
  unitId,
  day,
  calendars,
  calendarId: initialCalendarId,
  onSaved,
  onReload,
}: EventEditorProps) {
  const latest = useFragment(
    // Some are read by linkItems and initialTimes.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment EventEditor_event on CalendarEvent {
        id
        version
        title
        description
        allDay
        startTime
        endTime
        startDate
        endDate
        repeat
        repeatUntil
        calendarId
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
      }
    `,
    /* eslint-enable relay/unused-fields */
    eventKey,
  );
  // As it was when the form was filled in: saving over a version that was never shown
  // here would undo someone's change.
  const [event] = useState(latest);
  const environment = useRelayEnvironment();

  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [calendarId, setCalendarId] = useState(
    event ? (event.calendarId ?? null) : initialCalendarId,
  );
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  // As `datetime-local` inputs have them; all day, only the dates count.
  const [{ start, end }, setTimes] = useState(() => initialTimes(event, day));
  const [repeat, setRepeat] = useState<Repeat | null>(() =>
    event?.repeat === "DAILY" || event?.repeat === "WEEKLY"
      ? event.repeat
      : null,
  );
  const [until, setUntil] = useState(event?.repeatUntil ?? null);
  const [links, setLinks] = useState<readonly LinkItem[]>(() =>
    event ? linkItems(event) : [],
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const switchAllDay = (on: boolean) => {
    setAllDay(on);
    const [startTime, endTime] = [fromInput(start), fromInput(end)];
    if (startTime === null || endTime === null) return;
    if (on) {
      // One ending at midnight isn't on the next day.
      const last = lastDay({ startTime, endTime });
      setTimes({ start, end: `${last}T${end.slice(11)}` });
    } else if (endTime <= startTime) {
      setTimes({ start, end: toInput(startTime + HOUR) });
    }
  };
  // Keeps its length, so that moving an event is one change rather than two.
  const moveStart = (next: string) => {
    let moved = end;
    if (allDay) {
      if (start && next && end)
        moved = `${addDays(next.slice(0, 10), Math.max(0, daysBetween(start.slice(0, 10), end.slice(0, 10))))}T${end.slice(11)}`;
    } else {
      const [from, to, last] = [start, next, end].map(fromInput);
      if (from !== null && to !== null && last !== null)
        moved = toInput(last + to - from);
    }
    setTimes({ start: next, end: moved });
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const [startTime, endTime] = [fromInput(start), fromInput(end)];
    if (startTime === null || endTime === null)
      return setProblem("Choose when it starts and ends.");
    if (repeat && until === "")
      return setProblem("Choose the last day it repeats.");
    const timing = allDay
      ? { startDate: start.slice(0, 10), endDate: end.slice(0, 10) }
      : { startTime, endTime };
    const repeatUntil = repeat && until;
    const wrong = eventProblem({ title, timing, repeat, repeatUntil });
    setConflict(false);
    setProblem(wrong);
    if (wrong) return;
    setBusy(true);
    const idsOf = (name: LinkItem["field"]) =>
      links.filter((l) => l.field === name).map((l) => l.id);
    const input = {
      title: title.trim(),
      description: description.trim(),
      // Always given: null clears each of these.
      calendarId,
      repeat,
      repeatUntil,
      allDay,
      ...timing,
      // Left out where nothing was changed.
      noteIds: changedIds(idsOf("noteIds"), event?.noteIds ?? NO_IDS),
      documentIds: changedIds(
        idsOf("documentIds"),
        event?.documentIds ?? NO_IDS,
      ),
    };
    try {
      if (event) {
        await mutate<EventEditorUpdateMutation>(
          environment,
          graphql`
            mutation EventEditorUpdateMutation(
              $id: ID!
              $expectedVersion: Int!
              $title: String
              $description: String
              $calendarId: ID
              $allDay: Boolean
              $startTime: Int
              $endTime: Int
              $startDate: String
              $endDate: String
              $repeat: EventRepeat
              $repeatUntil: String
              $noteIds: [ID!]
              $documentIds: [ID!]
            ) {
              updateCalendarEvent(
                id: $id
                expectedVersion: $expectedVersion
                title: $title
                description: $description
                calendarId: $calendarId
                allDay: $allDay
                startTime: $startTime
                endTime: $endTime
                startDate: $startDate
                endDate: $endDate
                repeat: $repeat
                repeatUntil: $repeatUntil
                noteIds: $noteIds
                documentIds: $documentIds
              ) {
                # Shown by the month, which this changes at once.
                # eslint-disable-next-line relay/unused-fields
                title
                # eslint-disable-next-line relay/unused-fields
                calendarId
              }
            }
          `,
          { id: event.id, expectedVersion: event.version, ...input },
        );
        onSaved("Event saved.");
      } else {
        await mutate<EventEditorCreateMutation>(
          environment,
          graphql`
            mutation EventEditorCreateMutation(
              $unitId: ID!
              $title: String!
              $description: String
              $calendarId: ID
              $allDay: Boolean!
              $startTime: Int
              $endTime: Int
              $startDate: String
              $endDate: String
              $repeat: EventRepeat
              $repeatUntil: String
              $noteIds: [ID!]
              $documentIds: [ID!]
            ) {
              createCalendarEvent(
                locationId: $unitId
                title: $title
                description: $description
                calendarId: $calendarId
                allDay: $allDay
                startTime: $startTime
                endTime: $endTime
                startDate: $startDate
                endDate: $endDate
                repeat: $repeat
                repeatUntil: $repeatUntil
                noteIds: $noteIds
                documentIds: $documentIds
              ) {
                __typename
              }
            }
          `,
          { unitId, ...input },
        );
        onSaved("Event added.", firstDay(timing));
      }
    } catch (error) {
      setConflict(isConflict(error));
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  const type = allDay ? "date" : "datetime-local";
  const shown = (value: string) => (allDay ? value.slice(0, 10) : value);
  // A date input holds just the day; the time is kept for switching back.
  const entered = (value: string, previous: string) =>
    allDay && value ? `${value}T${previous.slice(11) || "09:00"}` : value;

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      {event?.repeat && (
        <p className="m-0 rounded-lg bg-brand/10 px-3 py-2">
          This event repeats. Your changes apply to every occurrence, and the
          times below are for the first one.
        </p>
      )}
      <label className={label}>
        Title
        <input
          className={`${field} text-lg`}
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          className="size-5"
          checked={allDay}
          onChange={(e) => switchAllDay(e.target.checked)}
        />
        All day
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          {allDay ? "First day" : "Starts"}
          <input
            type={type}
            className={field}
            value={shown(start)}
            onChange={(e) => moveStart(entered(e.target.value, start))}
          />
        </label>
        <label className={label}>
          {allDay ? "Last day" : "Ends"}
          <input
            type={type}
            className={field}
            value={shown(end)}
            onChange={(e) =>
              setTimes({ start, end: entered(e.target.value, end) })
            }
          />
        </label>
      </div>
      <div>
        <div className="flex flex-wrap items-end gap-4">
          <label className={label}>
            Repeats
            <select
              className={cn(field, "w-auto")}
              value={repeat ?? ""}
              onChange={(e) => {
                const { value } = e.target;
                setRepeat(
                  value === "DAILY" || value === "WEEKLY" ? value : null,
                );
              }}
            >
              <option value="">Never</option>
              <option value="DAILY">Every day</option>
              <option value="WEEKLY">Every week</option>
            </select>
          </label>
          {repeat && (
            <label className="flex cursor-pointer items-center gap-2 py-2">
              <input
                type="checkbox"
                className="size-5"
                checked={until !== null}
                onChange={(e) =>
                  setUntil(
                    e.target.checked
                      ? addDays(
                          start.slice(0, 10) || day,
                          repeat === "DAILY" ? 6 : 28,
                        )
                      : null,
                  )
                }
              />
              Stops repeating
            </label>
          )}
          {repeat && until !== null && (
            <label className={label}>
              Last time
              <input
                type="date"
                className={cn(field, "w-auto")}
                value={until}
                onChange={(e) => setUntil(e.target.value)}
              />
            </label>
          )}
        </div>
        {repeat && (
          <p className="mt-1.5 mb-0 text-sm text-ink-muted">
            {repeatText(repeat, until)}.
          </p>
        )}
      </div>
      {calendars.length > 0 && (
        <label className={label}>
          Calendar
          <select
            className={field}
            value={calendarId ?? ""}
            onChange={(e) => setCalendarId(e.target.value || null)}
          >
            <option value="">None</option>
            {calendars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={label}>
        Details
        <textarea
          rows={3}
          className={field}
          placeholder="Where, what to bring, who to call…"
          value={description}
          maxLength={5000}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <section aria-label="Notes and documents">
        <h3 className="m-0 mb-1 text-sm font-normal text-ink-muted">
          Notes and documents
        </h3>
        <TaskLinks unitId={unitId} links={links} onChange={setLinks} />
      </section>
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
          {busy ? "Saving…" : event ? "Save" : "Add event"}
        </button>
      </div>
    </form>
  );
}

function initialTimes(
  event: EventEditor_event$data | null | undefined,
  day: string,
) {
  if (event?.startTime != null && event.endTime != null)
    return { start: toInput(event.startTime), end: toInput(event.endTime) };
  const first = event?.startDate ?? day;
  const from = defaultStart(first);
  const start = toInput(from);
  const end = toInput(from + HOUR);
  if (!event) return { start, end };
  // Times to start from, should it stop being all day.
  return {
    start: `${first}T${start.slice(11)}`,
    end: `${event.endDate ?? first}T${end.slice(11)}`,
  };
}
