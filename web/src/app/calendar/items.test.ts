import { describe, expect, it } from "vitest";

import { fromInput } from "../meetings/time";
import {
  daysWindow,
  defaultStart,
  eventProblem,
  isShown,
  livePicks,
  monthWeeks,
  onDays,
  otherMonth,
  parseDay,
  RESERVATIONS,
  startOnDay,
  timeOnDay,
  toItems,
} from "./items";

const at = (time: string) => fromInput(time)!;
const calendars = [{ id: "c", name: "Training", color: "RED" }];
const event = (
  id: string,
  times: object,
  calendarId: string | null = null,
) => ({
  ...times,
  event: { id, title: id, calendarId, repeat: null },
});
const items = toItems(
  [
    event("late", {
      startTime: at("2026-12-24T18:00"),
      endTime: at("2026-12-26T02:00"),
    }),
    event(
      "early",
      { startTime: at("2026-12-24T09:00"), endTime: at("2026-12-24T10:00") },
      "c",
    ),
    event("camp", { startDate: "2026-12-24", endDate: "2026-12-25" }, "gone"),
  ],
  [
    {
      id: "r",
      startTime: at("2026-12-25T20:00"),
      endTime: at("2026-12-26T00:00"),
      reservedFor: "Alex Kim",
      reservedForParties: [{ kind: "MEMBER", id: "me", name: "Alex Kim" }],
      reservedForViewer: true,
      equipment: [{ name: "Truck" }, { name: "Trailer" }],
    },
  ],
  calendars,
);

describe("onDays", () => {
  it("puts items on each day they touch, all-day ones first", () => {
    const days = onDays(items, ["2026-12-24", "2026-12-25", "2026-12-26"]);
    const ids = [...days.values()].map((list) => list.map((i) => i.id));
    expect(ids).toEqual([
      ["camp", "early", "late"],
      ["camp", "late", "r"],
      // The reservation ends at midnight, so it isn't on this day.
      ["late"],
    ]);
  });
});

describe("toItems", () => {
  it("colours events by their calendar, and names who reservations are for", () => {
    expect(items.map((i) => i.color)).toEqual([
      "#F47B20",
      "#E03131",
      "#F47B20",
      "#0B7285",
    ]);
    expect(items[3].title).toBe("Truck, Trailer · you");
  });
});

describe("picking calendars", () => {
  const shown = (picked: string[]) =>
    items.filter((i) => isShown(i, picked)).map((i) => i.id);

  it("shows everything with none picked, or else only theirs", () => {
    expect(shown([])).toHaveLength(4);
    expect(shown(["c"])).toEqual(["early"]);
    expect(shown(["c", RESERVATIONS])).toEqual(["early", "r"]);
  });

  it("forgets deleted calendars", () => {
    expect(livePicks(["gone", RESERVATIONS, "c"], calendars)).toEqual([
      RESERVATIONS,
      "c",
    ]);
  });
});

describe("months", () => {
  it("fills whole weeks from Monday", () => {
    const weeks = monthWeeks("2026-12-24");
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBe("2026-11-30");
    expect(weeks[4][6]).toBe("2027-01-03");
    // One that starts on a Monday and is exactly four weeks.
    expect(monthWeeks("2027-02-10")).toHaveLength(4);
    expect(daysWindow(weeks.flat())).toEqual({
      from: at("2026-11-30T00:00"),
      to: at("2027-01-04T00:00"),
    });
  });

  it("goes to today in this month, and the first in others", () => {
    expect(otherMonth("2026-12-31", 2, "2026-12-24")).toBe("2027-02-01");
    expect(otherMonth("2027-01-31", -1, "2026-12-24")).toBe("2026-12-24");
  });

  it("only takes real days from the address", () => {
    expect(parseDay("2026-12-24")).toBe("2026-12-24");
    expect(parseDay("2026-02-30")).toBeNull();
    expect(parseDay("tomorrow")).toBeNull();
    expect(parseDay(null)).toBeNull();
  });
});

describe("times on a day", () => {
  it("says what of a long event is on each day", () => {
    const [late, early, camp] = items;
    expect(timeOnDay(early, "2026-12-24")).toBe("9:00 am – 10:00 am");
    expect(timeOnDay(late, "2026-12-24")).toBe("From 6:00 pm");
    expect(timeOnDay(late, "2026-12-25")).toBe("All day");
    expect(timeOnDay(late, "2026-12-26")).toBe("Until 2:00 am");
    expect(timeOnDay(camp, "2026-12-24")).toBe("All day");
    expect(startOnDay(late, "2026-12-24")).toBe("6 pm");
    expect(startOnDay(late, "2026-12-25")).toBeNull();
  });

  it("starts a new event at the next hour today, or else 9 am", () => {
    const now = new Date(2026, 11, 24, 14, 20);
    expect(defaultStart("2026-12-24", now)).toBe(at("2026-12-24T15:00"));
    expect(defaultStart("2026-12-25", now)).toBe(at("2026-12-25T09:00"));
  });
});

describe("eventProblem", () => {
  const draft = {
    title: "Training",
    timing: { startDate: "2026-12-24", endDate: "2026-12-24" },
    repeat: null,
    repeatUntil: null,
  };

  it("allows what the API does", () => {
    expect(eventProblem(draft)).toBeNull();
    expect(eventProblem({ ...draft, repeat: "DAILY" })).toBeNull();
    expect(
      eventProblem({
        ...draft,
        timing: { startDate: "2026-12-24", endDate: "2026-12-30" },
        repeat: "WEEKLY",
      }),
    ).toBeNull();
  });

  it("says what is wrong", () => {
    const days = { startDate: "2026-12-24", endDate: "2026-12-31" };
    expect(eventProblem({ ...draft, title: " " })).toMatch("title");
    expect(
      eventProblem({ ...draft, timing: { startTime: 60, endTime: 60 } }),
    ).toMatch("after the start");
    expect(eventProblem({ ...draft, timing: days, repeat: "DAILY" })).toMatch(
      "a day long",
    );
    expect(eventProblem({ ...draft, timing: days, repeat: "WEEKLY" })).toMatch(
      "a week long",
    );
    expect(
      eventProblem({ ...draft, repeat: "DAILY", repeatUntil: "2026-12-23" }),
    ).toMatch("before it starts");
  });
});
