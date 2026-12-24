import { describe, expect, it } from "vitest";

import { arrange } from "./listing";

const task = (id: string, showDate: string, more = {}) => ({
  id,
  open: true,
  overdue: false,
  showDate,
  createdAt: 1,
  list: null as { id: string } | null,
  ...more,
});
const TODAY = "2026-12-23";
const ids = (tasks: { id: string }[]) => tasks.map((t) => t.id);

describe("arrange", () => {
  const tasks = [
    task("later", "2026-12-30"),
    task("today", TODAY),
    task("sooner", "2026-12-24", { list: { id: "shed" } }),
    task("old", "2026-12-01"),
    task("overdue", "2026-12-20", { overdue: true, list: { id: "shed" } }),
    task("done", TODAY, { open: false }),
  ];

  it("shows what is due, overdue first, without what was completed", () => {
    expect(ids(arrange(tasks, "DUE", null, TODAY))).toEqual([
      "overdue",
      "old",
      "today",
    ]);
  });

  it("shows what is scheduled, soonest first", () => {
    expect(ids(arrange(tasks, "SCHEDULED", null, TODAY))).toEqual([
      "sooner",
      "later",
    ]);
  });

  it("narrows to a list", () => {
    expect(ids(arrange(tasks, "DUE", "shed", TODAY))).toEqual(["overdue"]);
  });
});
