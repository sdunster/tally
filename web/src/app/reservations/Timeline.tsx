import { useLayoutEffect, useRef } from "react";
import { graphql, useFragment } from "react-relay";
import { Link, type To } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { cn } from "../../lib/tw";
import { outlineButton } from "../meetings/styles";
import { rangeText } from "../meetings/time";
import type { Timeline_reservations$key } from "./__generated__/Timeline_reservations.graphql";
import { underWay, whoText } from "./listing";
import { DAYS_BEFORE, timelineDays, timelineRows, TOTAL_DAYS } from "./layout";

const DAY_WIDTH = 96;
const MIN_BAR_WIDTH = 48;
const LANE_HEIGHT = 32;
const LANE_GAP = 4;
const ROW_PADDING = 6;

/** Today at the left, with the day before it showing. */
const TODAY_X = (DAYS_BEFORE - 1) * DAY_WIDTH;

const weekday = new Intl.DateTimeFormat("en-AU", { weekday: "short" });
const date = new Intl.DateTimeFormat("en-AU", {
  day: "numeric",
  month: "short",
});

/**
 * Days across and equipment down, with a bar for each reservation, from 4 weeks before
 * today to 12 weeks after. It scrolls in a box of its own, keeping the days and the
 * equipment's names in view.
 */
export default function Timeline({
  reservations: reservationsKey,
  now,
  to,
}: {
  reservations: Timeline_reservations$key;
  now: Date;
  /** The address that opens one. */
  to: (id: string) => To;
}) {
  const reservations = useFragment(
    // Some are read by the functions in listing.ts and layout.ts.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment Timeline_reservations on EquipmentReservation
      @relay(plural: true) {
        id
        startTime
        endTime
        equipment {
          id
          name
        }
        reservedFor
        reservedForViewer
        reservedForParties {
          name
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    reservationsKey,
  );
  const box = useRef<HTMLDivElement>(null);
  const days = timelineDays(now);
  const rows = timelineRows(reservations, days, DAY_WIDTH, MIN_BAR_WIDTH);
  const empty = rows.length === 0;

  useLayoutEffect(() => {
    if (!empty) box.current?.scrollTo({ left: TODAY_X });
  }, [empty]);

  if (empty)
    return (
      <Muted className="py-8 text-center">
        No reservations in the 4 weeks before today or the 12 weeks after.
      </Muted>
    );

  const move = (days: number) =>
    box.current?.scrollBy({ left: days * DAY_WIDTH, behavior: "smooth" });

  return (
    <>
      <div className="mb-3 flex justify-end gap-2">
        <button
          type="button"
          className={outlineButton}
          onClick={() => move(-7)}
        >
          Week before
        </button>
        <button
          type="button"
          className={outlineButton}
          onClick={() =>
            box.current?.scrollTo({ left: TODAY_X, behavior: "smooth" })
          }
        >
          Today
        </button>
        <button type="button" className={outlineButton} onClick={() => move(7)}>
          Week after
        </button>
      </div>
      <div
        ref={box}
        className="relative isolate max-h-[75dvh] scroll-pt-14 scroll-pl-28 overflow-auto rounded-xl border border-line sm:scroll-pl-48"
      >
        <div className="w-max">
          <div className="sticky top-0 z-20 flex h-14 border-b border-line bg-surface">
            <div className="sticky left-0 z-10 flex w-28 shrink-0 items-center border-r border-line bg-surface px-3 text-sm text-ink-muted sm:w-48">
              Equipment
            </div>
            {days.slice(0, TOTAL_DAYS).map((day, i) => {
              const today = i === DAYS_BEFORE;
              return (
                <div
                  key={day}
                  aria-current={today ? "date" : undefined}
                  style={{ width: DAY_WIDTH }}
                  className={cn(
                    "flex shrink-0 flex-col items-center justify-center border-l border-line-faint text-sm",
                    today && "bg-navy text-white dark:text-neutral-900",
                  )}
                >
                  <span className={cn(!today && "text-ink-muted")}>
                    {weekday.format(day * 1000)}
                  </span>
                  <span className="font-semibold">
                    {date.format(day * 1000)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="relative">
            <Columns days={days} />
            {rows.map((row) => (
              <section
                key={row.id}
                aria-label={row.name}
                className="relative flex border-b border-line-faint last:border-b-0"
                style={{
                  height:
                    ROW_PADDING * 2 +
                    row.lanes * (LANE_HEIGHT + LANE_GAP) -
                    LANE_GAP,
                }}
              >
                <h2 className="sticky left-0 z-10 m-0 flex w-28 shrink-0 items-center border-r border-line bg-surface px-3 text-base/tight font-semibold sm:w-48">
                  <span className="line-clamp-2" title={row.name}>
                    {row.name}
                  </span>
                </h2>
                <div
                  className="relative"
                  style={{ width: TOTAL_DAYS * DAY_WIDTH }}
                >
                  {row.bars.map(({ reservation: r, x, width, lane }) => {
                    const text = `For ${whoText(r)}, ${rangeText(r.startTime, r.endTime, now)}`;
                    return (
                      <Link
                        key={r.id}
                        to={to(r.id)}
                        title={text}
                        aria-label={text}
                        style={{
                          left: x,
                          width,
                          top: ROW_PADDING + lane * (LANE_HEIGHT + LANE_GAP),
                          height: LANE_HEIGHT,
                        }}
                        className={cn(
                          "absolute flex items-center overflow-clip rounded-md bg-navy px-1.5 text-sm text-white no-underline hover:bg-navy-active focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-menu dark:text-neutral-900",
                          underWay(r, now) &&
                            "bg-confirm hover:bg-confirm-active dark:text-white",
                        )}
                      >
                        {/* Stays in view while a long bar scrolls under the names. */}
                        <span className="sticky left-30 truncate sm:left-50">
                          {whoText(r)}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/** Behind the rows: a line between days, with today and weekends shaded. */
function Columns({ days }: { days: readonly number[] }) {
  return (
    <div aria-hidden className="absolute inset-y-0 left-28 flex sm:left-48">
      {days.slice(0, TOTAL_DAYS).map((day, i) => (
        <div
          key={day}
          style={{ width: DAY_WIDTH }}
          className={cn(
            "shrink-0 border-l border-line-faint",
            [0, 6].includes(new Date(day * 1000).getDay()) &&
              "bg-surface-raised",
            i === DAYS_BEFORE && "bg-navy/15",
          )}
        />
      ))}
    </div>
  );
}
