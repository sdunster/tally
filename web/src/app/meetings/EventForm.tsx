import { useState, type FormEvent } from "react";
import { graphql } from "react-relay";

import { Popover } from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import type { EventFormCreateMutation } from "./__generated__/EventFormCreateMutation.graphql";
import type {
  EventFormQuery,
  EventFormQuery$data,
} from "./__generated__/EventFormQuery.graphql";
import type { EventFormUpdateMutation } from "./__generated__/EventFormUpdateMutation.graphql";
import { useMeeting } from "./MeetingContext";
import { field, label, primaryButton } from "./styles";
import { addDays, dateToDay, fromInput, toInput } from "./time";

/** Add a calendar event, or (with `eventId`) change one. */
export default function EventForm({
  eventId = null,
  onSaved,
  onClose,
}: {
  eventId?: string | null;
  onSaved?: (id: string, title: string) => void;
  onClose: () => void;
}) {
  return (
    <Popover
      keeps
      title={eventId ? "Edit event" : "New event"}
      onClose={onClose}
    >
      <Loader eventId={eventId} onSaved={onSaved} onClose={onClose} />
    </Popover>
  );
}

interface Props {
  eventId: string | null;
  onSaved?: (id: string, title: string) => void;
  onClose: () => void;
}

function Loader(props: Props) {
  const { session } = useMeeting();
  const data = useRetryableLazyLoadQuery<EventFormQuery>(
    graphql`
      query EventFormQuery($unitId: ID!, $id: ID!, $editing: Boolean!) {
        tallyLocation(id: $unitId) {
          calendars {
            id
            name
          }
        }
        calendarEvent(id: $id) @include(if: $editing) {
          id
          title
          description
          allDay
          startTime
          endTime
          startDate
          endDate
          repeat
          calendarId
          version
        }
      }
    `,
    {
      unitId: session.unitId,
      id: props.eventId ?? "",
      editing: props.eventId !== null,
    },
    // What is edited is what is there now, not what was when the topic was read.
    { fetchPolicy: "network-only" },
  );
  if (props.eventId && !data.calendarEvent)
    return <p className="m-0">This event has been deleted.</p>;
  return (
    <Fields
      {...props}
      event={data.calendarEvent ?? null}
      calendars={data.tallyLocation.calendars}
    />
  );
}

function Fields({
  event,
  calendars,
  onSaved,
  onClose,
}: Props & {
  event: NonNullable<EventFormQuery$data["calendarEvent"]> | null;
  calendars: EventFormQuery$data["tallyLocation"]["calendars"];
}) {
  const { session, run } = useMeeting();
  const [title, setTitle] = useState(event?.title ?? "");
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [start, setStart] = useState(() => initialStart(event));
  const [end, setEnd] = useState(() => initialEnd(event));
  const [calendarId, setCalendarId] = useState(event?.calendarId ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const moveStart = (next: string) => {
    // Keep its length, so moving an event is one change rather than two.
    const [from, to, until] = [start, next, end].map(fromInput);
    if (from !== null && to !== null && until !== null)
      setEnd(toInput(until + to - from));
    setStart(next);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const startTime = fromInput(start);
    const endTime = fromInput(end);
    if (!title.trim()) return setProblem("Give the event a title.");
    if (startTime === null || endTime === null)
      return setProblem("Choose when it starts and ends.");
    const [startDate, endDate] = [start.slice(0, 10), end.slice(0, 10)];
    if (allDay ? endDate < startDate : endTime <= startTime)
      return setProblem("The end must be after the start.");
    setProblem(null);
    setBusy(true);
    const fields = {
      title: title.trim(),
      description: description.trim(),
      calendarId: calendarId || null,
      allDay,
      ...(allDay ? { startDate, endDate } : { startTime, endTime }),
    };
    const worked = await run(async () => {
      if (event) {
        await session.mutate<EventFormUpdateMutation>(
          graphql`
            mutation EventFormUpdateMutation(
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
              ) {
                id
                title
              }
            }
          `,
          { id: event.id, expectedVersion: event.version, ...fields },
        );
        // An occurrence's times aren't part of the event, so read the topics again.
        await session.reload();
        onSaved?.(event.id, fields.title);
      } else {
        const { createCalendarEvent } =
          await session.mutate<EventFormCreateMutation>(
            graphql`
              mutation EventFormCreateMutation(
                $unitId: ID!
                $title: String!
                $description: String
                $calendarId: ID
                $allDay: Boolean!
                $startTime: Int
                $endTime: Int
                $startDate: String
                $endDate: String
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
                ) {
                  id
                }
              }
            `,
            { unitId: session.unitId, ...fields },
          );
        onSaved?.(createCalendarEvent.id, fields.title);
      }
    });
    if (worked) onClose();
    else setBusy(false);
  };

  const type = allDay ? "date" : "datetime-local";
  // A date input holds just the day; the time is kept for switching back.
  const shown = (value: string) => (allDay ? value.slice(0, 10) : value);
  const entered = (value: string, previous: string) =>
    allDay && value ? `${value}T${previous.slice(11)}` : value;

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {event?.repeat && (
        <p className="m-0 rounded-lg bg-brand/10 px-3 py-2">
          This event repeats. Your changes apply to every occurrence, and the
          times below are for the first one.
        </p>
      )}
      <label className={label}>
        Title
        <input
          autoFocus
          className={`${field} text-lg`}
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={allDay}
          onChange={(e) => setAllDay(e.target.checked)}
        />
        All day
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Starts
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
            onChange={(e) => setEnd(entered(e.target.value, end))}
          />
        </label>
      </div>
      {calendars.length > 0 && (
        <label className={label}>
          Calendar
          <select
            className={field}
            value={calendarId}
            onChange={(e) => setCalendarId(e.target.value)}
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
        {event ? "Save" : "Add event"}
      </button>
    </form>
  );
}

type Existing = NonNullable<EventFormQuery$data["calendarEvent"]> | null;

// A new event starts at 7 pm tomorrow, about when a unit meets, for two hours.
function initialStart(event: Existing): string {
  if (event?.startTime != null) return toInput(event.startTime);
  return `${event?.startDate ?? addDays(dateToDay(new Date()), 1)}T19:00`;
}

function initialEnd(event: Existing): string {
  if (event?.endTime != null) return toInput(event.endTime);
  return `${event?.endDate ?? addDays(dateToDay(new Date()), 1)}T21:00`;
}
