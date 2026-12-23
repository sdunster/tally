import { describe, expect, it } from "vitest";

import { dayInText, formatRecurrence, todaySydney, whenLabel } from "./dates";

const TODAY = "2026-12-23";

const due = (dueDate: string, more = {}) => ({
  dueDate,
  showDate: dueDate,
  overdue: false,
  overdueFrom: null,
  ...more,
});

describe("task dates", () => {
  it("takes today from Sydney, wherever the browser is", () => {
    expect(todaySydney(new Date("2026-12-22T12:59:00Z"))).toBe("2026-12-22");
    expect(todaySydney(new Date("2026-12-22T13:00:00Z"))).toBe("2026-12-23");
  });

  it("names the days around today", () => {
    expect(dayInText("2026-12-22", TODAY)).toBe("yesterday");
    expect(dayInText("2026-12-23", TODAY)).toBe("today");
    expect(dayInText("2026-12-24", TODAY)).toBe("tomorrow");
    expect(dayInText("2026-12-29", TODAY)).toBe("Tue 29 Dec");
  });

  it("says when a task is due", () => {
    expect(whenLabel(due(TODAY), "DUE", TODAY)).toBe("Due today");
    expect(whenLabel(due("2026-12-22", { overdue: true }), "DUE", TODAY)).toBe(
      "Overdue, due yesterday",
    );
    expect(whenLabel(due("2026-12-24"), "SCHEDULED", TODAY)).toBe(
      "Starts tomorrow",
    );
    expect(
      whenLabel({ ...due(TODAY), dueDate: null }, "DUE", TODAY),
    ).toBeNull();
  });

  it("gives a weekly task its full week", () => {
    const weekly = due(TODAY, { overdueFrom: "2026-12-30" });
    expect(whenLabel(weekly, "DUE", TODAY)).toBe("Due by Tue 29 Dec");
  });

  it("says how often a task repeats", () => {
    expect(formatRecurrence({ every: 1, unit: "WEEKS" })).toBe("Every week");
    expect(formatRecurrence({ every: 3, unit: "DAYS" })).toBe("Every 3 days");
  });
});
