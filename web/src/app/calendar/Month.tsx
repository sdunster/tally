import { Link } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import { dayTitle, dayToDate } from "../meetings/time";
import type { monthQuery as MonthQuery } from "./__generated__/monthQuery.graphql";
import {
  isShown,
  onDays,
  startOnDay,
  timeOnDay,
  toItems,
  type Calendar,
  type CalendarItem,
} from "./items";
import { monthQuery } from "./monthQuery";

/** The page's address with something else shown. */
export type Showing = (next?: {
  day?: string;
  show?: readonly string[];
  event?: string;
  reservation?: string;
}) => { search: string };

interface View {
  weeks: readonly (readonly string[])[];
  /** The day picked, which is in the month shown. */
  day: string;
  today: string;
  /** The calendars to show; with none, everything is. */
  picked: readonly string[];
  showing: Showing;
}

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** How many items there is room for on a day, or dots on a phone. */
const MAX_ITEMS = 3;

/** A month, read from the API. */
export default function Month({
  variables,
  calendars,
  ...view
}: View & {
  variables: MonthQuery["variables"];
  calendars: readonly Calendar[];
}) {
  const { tallyLocation } = useRetryableLazyLoadQuery<MonthQuery>(
    monthQuery,
    variables,
    { fetchPolicy: "store-and-network" },
  );
  const items = toItems(
    tallyLocation.calendarEvents,
    tallyLocation.equipmentReservations,
    calendars,
  );
  return <MonthView {...view} items={items} />;
}

/** The month, and what is on the day picked. `items` is null while they load. */
export function MonthView({
  weeks,
  day: shownDay,
  today,
  picked,
  showing,
  items,
}: View & { items: readonly CalendarItem[] | null }) {
  const days = onDays(
    (items ?? []).filter((i) => isShown(i, picked)),
    weeks.flat(),
  );
  const open = (item: CalendarItem) => showing({ [item.kind]: item.id });
  const listed = days.get(shownDay) ?? [];
  return (
    <>
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th
                key={name}
                scope="col"
                className="pb-1 text-center text-sm font-normal text-ink-muted md:px-2 md:text-left"
              >
                <abbr title={name} className="no-underline">
                  {name.slice(0, 3)}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => (
                <Day
                  key={day}
                  day={day}
                  inMonth={day.slice(0, 7) === shownDay.slice(0, 7)}
                  picked={day === shownDay}
                  isToday={day === today}
                  items={days.get(day) ?? []}
                  to={showing({ day })}
                  open={open}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <section aria-labelledby="picked-day" className="mt-6">
        <h3 id="picked-day" className="m-0 mb-2 text-lg font-semibold">
          {dayTitle(shownDay)}
        </h3>
        {items === null ? (
          <Muted role="status">Loading…</Muted>
        ) : listed.length === 0 ? (
          <Muted>Nothing on this day.</Muted>
        ) : (
          <ul className="m-0 list-none p-0">
            {listed.map((item) => (
              <li
                key={item.key}
                className="border-b border-line-faint last:border-b-0"
              >
                <Link
                  to={open(item)}
                  className="flex items-stretch gap-3 rounded-lg px-2 py-2 text-ink no-underline hover:bg-surface-raised"
                >
                  <span
                    aria-hidden
                    className="w-1 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="min-w-0">
                    <span className="block wrap-break-word">{item.title}</span>
                    <span className="block text-sm text-ink-muted">
                      {timeOnDay(item, shownDay)}
                      {item.kind === "reservation" && ", reservation"}
                      {item.repeats && ", repeats"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Day({
  day,
  inMonth,
  picked,
  isToday,
  items,
  to,
  open,
}: {
  day: string;
  inMonth: boolean;
  picked: boolean;
  isToday: boolean;
  items: readonly CalendarItem[];
  to: { search: string };
  open: (item: CalendarItem) => { search: string };
}) {
  // One more than there is room for takes no more than saying that there is.
  const shown =
    items.length > MAX_ITEMS + 1 ? items.slice(0, MAX_ITEMS) : items;
  const more = items.length - shown.length;
  const colors = [...new Set(items.map((i) => i.color))].slice(0, MAX_ITEMS);
  const count =
    items.length === 0
      ? ""
      : `, ${items.length} ${items.length === 1 ? "item" : "items"}`;
  return (
    <td
      className={cn(
        "relative h-14 border border-line p-1 align-top md:h-32",
        !inMonth && "bg-surface-raised",
        picked && "outline-2 -outline-offset-2 outline-navy",
      )}
    >
      {/* Covers the day, under what is on it. */}
      <Link
        to={to}
        aria-label={`${dayTitle(day)}${count}`}
        aria-current={picked ? "date" : undefined}
        className="flex justify-center text-ink no-underline after:absolute after:inset-0 md:justify-start"
      >
        <span
          className={cn(
            "flex size-7 items-center justify-center rounded-full text-sm",
            !inMonth && "text-ink-muted",
            isToday && "bg-navy font-semibold text-white dark:text-neutral-900",
          )}
        >
          {dayToDate(day).getDate()}
        </span>
      </Link>
      <div aria-hidden className="mt-1 flex justify-center gap-1 md:hidden">
        {colors.map((color) => (
          <span
            key={color}
            className="size-1.5 rounded-full"
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
      <ul className="m-0 mt-1 hidden list-none flex-col gap-0.5 p-0 md:flex">
        {shown.map((item) => {
          const start = startOnDay(item, day);
          return (
            <li key={item.key} className="relative z-10">
              <Link
                to={open(item)}
                title={`${item.title}, ${timeOnDay(item, day)}`}
                className="block truncate rounded border-l-3 px-1.5 text-sm text-ink no-underline hover:underline"
                style={{
                  borderColor: item.color,
                  backgroundColor: `color-mix(in srgb, ${item.color} 18%, transparent)`,
                }}
              >
                {start && <span className="text-ink-muted">{start} </span>}
                {item.title}
              </Link>
            </li>
          );
        })}
        {more > 0 && (
          <li className="px-1.5 text-sm text-ink-muted">{more} more</li>
        )}
      </ul>
    </td>
  );
}
