import { Suspense, useState } from "react";
import { graphql } from "react-relay";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import Message from "../meetings/Message";
import { useMessage } from "../meetings/screen";
import { outlineButton, primaryButton, quietButton } from "../meetings/styles";
import { dateToDay } from "../meetings/time";
import NotFound from "../NotFound";
import SopBanner from "../photos/SopBanner";
import { useRefresh } from "../tasks/useRefresh";
import type { CalendarPageQuery } from "./__generated__/CalendarPageQuery.graphql";
import type { monthQuery as MonthQuery } from "./__generated__/monthQuery.graphql";
import CalendarReservationDialog from "./CalendarReservationDialog";
import CalendarsDialog from "./CalendarsDialog";
import { colorHex, RESERVATIONS_COLOR } from "./colors";
import EventDialog from "./EventDialog";
import {
  daysWindow,
  livePicks,
  monthTitle,
  monthWeeks,
  otherMonth,
  parseDay,
  RESERVATIONS,
} from "./items";
import Month, { MonthView, type Showing } from "./Month";
import { monthQuery } from "./monthQuery";

/**
 * A unit's shared calendar, as in the app: a month, and what is on the day picked. What is
 * shown is in the URL (`day`, `show` for the calendars picked, and `event` or `reservation`
 * for the one open, or `event=new`), so it can be linked to and reloaded.
 */
export default function CalendarPage() {
  const { unitId = "" } = useParams();
  const { locations } = useViewer();
  const unit = locations.find((l) => l.id === unitId);
  if (!unit) return <NotFound />;
  return <Calendar key={unitId} unit={unit} />;
}

function Calendar({ unit }: { unit: { id: string; name: string } }) {
  const unitId = unit.id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [message, say] = useMessage();
  const [managing, setManaging] = useState(false);

  const { tallyLocation } = useRetryableLazyLoadQuery<CalendarPageQuery>(
    graphql`
      query CalendarPageQuery($unitId: ID!) {
        tallyLocation(id: $unitId) {
          calendars {
            id
            name
            color
          }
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
    `,
    { unitId },
    { fetchPolicy: "store-and-network" },
  );
  const calendars = [...tallyLocation.calendars].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const sop = tallyLocation.sopNotes.find((s) => s.place === "CALENDAR")?.note;

  const today = dateToDay(new Date());
  const day = parseDay(params.get("day")) ?? today;
  const picked = livePicks(
    (params.get("show") ?? "").split(",").filter(Boolean),
    calendars,
  );
  const weeks = monthWeeks(day);
  const window = daysWindow(weeks.flat());
  const variables = { unitId, ...window };
  const changed = useRefresh<MonthQuery>(monthQuery, variables);

  /** The page's address, with only what is changed being different. */
  const showing: Showing = (next = {}) => {
    const query = new URLSearchParams();
    const nextDay = next.day ?? day;
    if (nextDay !== today) query.set("day", nextDay);
    const show = next.show ?? picked;
    if (show.length > 0) query.set("show", show.join());
    if (next.event) query.set("event", next.event);
    if (next.reservation) query.set("reservation", next.reservation);
    return { search: query.toString() };
  };
  const close = () => void navigate(showing());
  const toggled = (id: string) =>
    picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];

  const eventId = params.get("event");
  const reservationId = params.get("reservation");
  const pickedCalendars = picked.filter((p) => p !== RESERVATIONS);
  const view = { weeks, day, today, picked, showing };

  return (
    <div className="mx-auto max-w-7xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {unit.name}
        </Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="m-0 font-title text-3xl text-navy">Calendar</h1>
        <Link
          to={showing({ event: "new" })}
          className={`${primaryButton} ml-auto no-underline`}
        >
          New event
        </Link>
      </div>
      <div className="flex flex-col gap-6 md:flex-row md:gap-8">
        <nav aria-label="Calendars" className="md:w-48 md:shrink-0">
          <ul className="m-0 flex list-none flex-wrap gap-1 p-0 md:flex-col">
            <Pick
              name="Everything"
              on={picked.length === 0}
              to={showing({ show: [] })}
            />
            <Pick
              name="Reservations"
              color={RESERVATIONS_COLOR}
              on={picked.includes(RESERVATIONS)}
              to={showing({ show: toggled(RESERVATIONS) })}
            />
            {calendars.map((c) => (
              <Pick
                key={c.id}
                name={c.name}
                color={colorHex(c.color)}
                on={picked.includes(c.id)}
                to={showing({ show: toggled(c.id) })}
              />
            ))}
            <li>
              <button
                type="button"
                className={quietButton}
                onClick={() => setManaging(true)}
              >
                Manage calendars
              </button>
            </li>
          </ul>
        </nav>
        <div className="min-w-0 flex-1">
          {sop && (
            <SopBanner id={sop.id} title={sop.title} content={sop.content} />
          )}
          <div className="mb-3 flex items-center gap-2">
            <h2 className="m-0 mr-auto text-xl font-semibold">
              {monthTitle(day)}
            </h2>
            <Link
              to={showing({ day: today })}
              className={`${outlineButton} no-underline`}
            >
              Today
            </Link>
            <Link
              to={showing({ day: otherMonth(day, -1, today) })}
              aria-label="Previous month"
              className={`${outlineButton} no-underline`}
            >
              ‹
            </Link>
            <Link
              to={showing({ day: otherMonth(day, 1, today) })}
              aria-label="Next month"
              className={`${outlineButton} no-underline`}
            >
              ›
            </Link>
          </div>
          {/* Keyed, so another month shows at once, and fills in when it has loaded. */}
          <Suspense
            key={window.from}
            fallback={<MonthView {...view} items={null} />}
          >
            <Month {...view} variables={variables} calendars={calendars} />
          </Suspense>
        </div>
      </div>
      {eventId && (
        <EventDialog
          key={eventId}
          eventId={eventId === "new" ? null : eventId}
          unitId={unitId}
          day={day}
          window={window}
          calendars={calendars}
          calendarId={pickedCalendars.length === 1 ? pickedCalendars[0] : null}
          onSaved={(text, on) => {
            say(text);
            changed({ now: true });
            void navigate(showing(on ? { day: on } : {}));
          }}
          onDeleted={() => {
            say("Event deleted.");
            changed();
            close();
          }}
          onClose={close}
        />
      )}
      {!eventId && reservationId && (
        <CalendarReservationDialog
          key={reservationId}
          reservationId={reservationId}
          unitId={unitId}
          window={window}
          say={say}
          onSaved={() => {
            say("Reservation saved.");
            changed({ now: true });
          }}
          onCancelled={() => {
            say("Reservation cancelled.");
            changed();
            close();
          }}
          onClose={close}
        />
      )}
      {managing && (
        <CalendarsDialog
          unitId={unitId}
          calendars={calendars}
          onChanged={changed}
          onClose={() => setManaging(false)}
        />
      )}
      <Message text={message} />
    </div>
  );
}

/** A calendar to show or not, or everything. */
function Pick({
  name,
  color,
  on,
  to,
}: {
  name: string;
  color?: string;
  on: boolean;
  to: { search: string };
}) {
  return (
    <li className="max-w-full">
      <Link
        to={to}
        aria-current={on || undefined}
        className={cn(
          "flex items-center gap-2 rounded-lg px-3 py-1.5 text-ink no-underline hover:bg-surface-raised",
          on && "bg-surface-sunken font-semibold",
        )}
      >
        {color && (
          <span
            aria-hidden
            className="size-3 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
          />
        )}
        <span className="truncate">{name}</span>
      </Link>
    </li>
  );
}
