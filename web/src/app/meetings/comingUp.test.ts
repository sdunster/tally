import { describe, expect, it } from "vitest";

import { byDay, linksOf, type UpcomingItem } from "./comingUp";

const now = new Date(2026, 10, 18, 19, 30); // Wed 18 Nov 2026
const at = (day: number, hour: number) =>
  new Date(2026, 10, day, hour).getTime() / 1000;
const timed = (
  id: string,
  start: number,
  end: number,
  kind: UpcomingItem["kind"] = "event",
): UpcomingItem => ({
  kind,
  id,
  title: id,
  detail: "",
  startTime: start,
  endTime: end,
});
const allDay = (id: string, from: string, to = from): UpcomingItem => ({
  kind: "event",
  id,
  title: id,
  detail: "",
  startDate: from,
  endDate: to,
});

describe("byDay", () => {
  it("groups by day, all-day first, with what is under way under today", () => {
    const days = byDay(
      [
        timed("training", at(19, 19), at(19, 21)),
        allDay("course", "2026-11-19"),
        timed("truck", at(17, 9), at(20, 17), "reservation"),
        timed("later", at(30, 9), at(30, 10)),
      ],
      "2026-11-25",
      now,
    );
    expect(
      days.map((d) => [d.title, d.items.map((i) => `${i.id} ${i.when}`)]),
    ).toEqual([
      ["Today", ["truck Under way"]],
      ["Tomorrow", ["course All day", "training 7:00 pm"]],
    ]);
  });

  it("leaves out an all-day event that was yesterday", () => {
    expect(byDay([allDay("old", "2026-11-17")], "2026-11-25", now)).toEqual([]);
  });
});

describe("linksOf", () => {
  it("links a repeating event once and stops at the limit", () => {
    const events = Array.from({ length: 12 }, (_, i) =>
      timed(`e${i}`, at(19, 8), at(19, 9)),
    );
    const { links, left } = linksOf(
      byDay([...events, timed("e0", at(20, 8), at(20, 9))], "2026-11-25", now),
    );
    expect(links.calendarEventIds).toHaveLength(10);
    expect(left).toBe(2);
  });
});
