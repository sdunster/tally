import { graphql, useFragment } from "react-relay";
import { Link, type To } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { cn } from "../../lib/tw";
import type { ReservationList_reservations$key } from "./__generated__/ReservationList_reservations.graphql";
import {
  countClashes,
  groupByDay,
  timesText,
  underWay,
  whoText,
} from "./listing";

/** The reservations under way or coming up, soonest first, by day. */
export default function ReservationList({
  reservations: reservationsKey,
  now,
  to,
}: {
  reservations: ReservationList_reservations$key;
  now: Date;
  /** The address that opens one. */
  to: (id: string) => To;
}) {
  const reservations = useFragment(
    // Some are read by the functions in listing.ts.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment ReservationList_reservations on EquipmentReservation
      @relay(plural: true) {
        id
        startTime
        endTime
        equipmentIds
        equipment {
          id
          name
        }
        reservedFor
        reservedForViewer
        reservedForParties {
          name
        }
        description
      }
    `,
    /* eslint-enable relay/unused-fields */
    reservationsKey,
  );
  const days = groupByDay(reservations, now);
  const clashes = countClashes(days.flatMap((d) => d.items));

  if (days.length === 0)
    return (
      <Muted className="py-8 text-center">
        No upcoming reservations. Reserve some equipment and it will show here.
      </Muted>
    );
  return (
    <div className="flex flex-col gap-6">
      {days.map((day) => (
        <section key={day.title} aria-label={day.title}>
          <h2 className="m-0 mb-2 text-lg font-semibold">{day.title}</h2>
          <ul className="m-0 list-none divide-y divide-line-faint overflow-clip rounded-xl border border-line-faint p-0">
            {day.items.map((r) => {
              const live = underWay(r, now);
              const clashing = clashes.get(r.id) ?? 0;
              return (
                <li key={r.id}>
                  <Link
                    to={to(r.id)}
                    className="grid gap-x-6 gap-y-1 px-4 py-3 text-ink no-underline hover:bg-surface-raised sm:grid-cols-[14rem_1fr]"
                  >
                    <span className="flex flex-wrap items-center gap-2 self-start">
                      {timesText(r, now)}
                      {live && (
                        <span className="rounded-full bg-confirm px-2 text-sm font-semibold text-white">
                          Now
                        </span>
                      )}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block font-semibold wrap-break-word",
                          r.equipment.length === 0 && "font-normal italic",
                        )}
                      >
                        {r.equipment.map((e) => e.name).join(", ") ||
                          "Deleted equipment"}
                      </span>
                      <span className="block text-ink-muted">
                        For {whoText(r)}
                      </span>
                      {r.description && (
                        <span className="block truncate text-sm text-ink-muted">
                          {r.description}
                        </span>
                      )}
                      {clashing > 0 && (
                        <span className="block text-sm font-semibold text-amber-800 dark:text-amber-300">
                          Overlaps {clashing} other reservation
                          {clashing === 1 ? "" : "s"}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
