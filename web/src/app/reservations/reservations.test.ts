import { describe, expect, it } from "vitest";

import { fromInput } from "../meetings/time";
import {
  countClashes,
  groupByDay,
  rangeProblem,
  timesText,
  underWay,
  whoText,
} from "./listing";
import {
  DAYS_BEFORE,
  dayPosition,
  timelineDays,
  timelineRows,
  TOTAL_DAYS,
} from "./layout";

const at = (time: string) => fromInput(time)!;
const now = new Date(2026, 11, 1, 12);
const range = (start: string, end: string) => ({
  startTime: at(start),
  endTime: at(end),
});

describe("groupByDay", () => {
  it("leaves out what is over and puts what is under way under today", () => {
    const live = range("2026-11-29T09:00", "2026-12-02T09:00");
    const later = range("2026-12-01T18:00", "2026-12-01T20:00");
    const tomorrow = range("2026-12-02T08:00", "2026-12-02T09:00");
    const over = range("2026-12-01T08:00", "2026-12-01T12:00");
    expect(groupByDay([tomorrow, later, over, live], now)).toEqual([
      { title: "Today", items: [live, later] },
      { title: "Tomorrow", items: [tomorrow] },
    ]);
  });
});

describe("countClashes", () => {
  const booking = (
    id: string,
    start: number,
    end: number,
    ...ids: string[]
  ) => ({
    id,
    startTime: start,
    endTime: end,
    equipmentIds: ids,
  });

  it("counts only the same equipment at the same time", () => {
    const counts = countClashes([
      booking("a", 0, 10, "truck", "boat"),
      booking("b", 5, 15, "truck"),
      booking("ends as b starts", 0, 5, "truck"),
      booking("other equipment", 5, 15, "trailer"),
      booking("c", 9, 12, "boat"),
    ]);
    expect([...counts]).toEqual([
      ["a", 3],
      ["b", 1],
      ["ends as b starts", 1],
      ["c", 1],
    ]);
  });
});

describe("timesText", () => {
  it("names days only when it ends on another", () => {
    expect(timesText(range("2026-12-03T09:00", "2026-12-03T17:00"), now)).toBe(
      "9:00 am – 5:00 pm",
    );
    expect(timesText(range("2026-12-01T18:00", "2026-12-02T08:00"), now)).toBe(
      "Today, 6:00 pm – Tomorrow, 8:00 am",
    );
  });

  it("says when one under way ends", () => {
    const live = range("2026-12-01T12:00", "2026-12-01T17:00");
    expect(underWay(live, now)).toBe(true);
    expect(timesText(live, now)).toBe("Until 5:00 pm");
    expect(timesText(range("2026-11-30T12:00", "2026-12-02T17:00"), now)).toBe(
      "Until Tomorrow, 5:00 pm",
    );
  });
});

describe("whoText", () => {
  it("is you only when it is for nobody else", () => {
    const mine = { reservedFor: "Alex Kim", reservedForViewer: true };
    expect(whoText({ ...mine, reservedForParties: [{}] })).toBe("you");
    expect(
      whoText({
        reservedFor: "Alex Kim, Sam Lee",
        reservedForViewer: true,
        reservedForParties: [{}, {}],
      }),
    ).toBe("Alex Kim, Sam Lee");
  });
});

describe("rangeProblem", () => {
  const t = now.getTime() / 1000;
  it("has the API's rules", () => {
    expect(rangeProblem(null, t, now, true)).toMatch(/Choose when/);
    expect(rangeProblem(t, t, now, true)).toMatch(/after the start/);
    expect(rangeProblem(t, t + 367 * 86_400, now, true)).toMatch(/a year/);
    expect(rangeProblem(t - 20, t - 10, now, true)).toMatch(/in the future/);
    expect(rangeProblem(t, t + 60, now, true)).toBeNull();
  });

  it("allows one that is over to keep its times", () => {
    expect(rangeProblem(t - 20, t - 10, now, false)).toBeNull();
  });
});

describe("timeline", () => {
  const days = timelineDays(now);
  const truck = { id: "truck", name: "Truck" };
  const boat = { id: "boat", name: "Boat" };

  it("starts each day at midnight, across daylight saving changes", () => {
    expect(days).toHaveLength(TOTAL_DAYS + 1);
    expect(days[DAYS_BEFORE]).toBe(at("2026-12-01T00:00"));
    expect(days.every((d) => new Date(d * 1000).getHours() === 0)).toBe(true);
  });

  it("places times within the days", () => {
    expect(dayPosition(at("2026-12-01T12:00"), days)).toBe(DAYS_BEFORE + 0.5);
    expect(dayPosition(days[0] - 1, days)).toBe(0);
    expect(dayPosition(days[TOTAL_DAYS] + 1, days)).toBe(TOTAL_DAYS);
  });

  it("has a row for each piece reserved, by name, stacking overlaps", () => {
    const both = {
      ...range("2026-12-01T00:00", "2026-12-03T00:00"),
      equipment: [truck, boat],
    };
    const overlapping = {
      ...range("2026-12-02T00:00", "2026-12-04T00:00"),
      equipment: [truck],
    };
    const after = {
      ...range("2026-12-05T00:00", "2026-12-05T01:00"),
      equipment: [truck],
    };
    const old = {
      ...range("2026-01-01T00:00", "2026-01-02T00:00"),
      equipment: [{ id: "old", name: "Old" }],
    };
    const rows = timelineRows([overlapping, after, both, old], days, 100, 28);
    expect(rows.map((r) => [r.name, r.lanes])).toEqual([
      ["Boat", 1],
      ["Truck", 2],
    ]);
    const x = DAYS_BEFORE * 100;
    expect(rows[1].bars).toEqual([
      { reservation: both, x, width: 200, lane: 0 },
      { reservation: overlapping, x: x + 100, width: 200, lane: 1 },
      { reservation: after, x: x + 400, width: 28, lane: 0 },
    ]);
  });
});
