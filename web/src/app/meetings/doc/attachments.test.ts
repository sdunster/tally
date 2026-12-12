import { describe, expect, it } from "vitest";

import { linkIds, nameFor, textFor, type Attachment } from "./attachments";

const task = (id: string, name = id): Attachment => ({
  kind: "task",
  field: "taskIds",
  id,
  name,
});
const role = (id: string): Attachment => ({
  kind: "oncall",
  field: "onCallRoleIds",
  id,
  name: id,
});
const event = (id: string): Attachment => ({
  kind: "event",
  field: "calendarEventIds",
  id,
  name: id,
});

describe("nameFor", () => {
  it("is one thing's own name, and the plural for more", () => {
    expect(nameFor([role("Duty Officer")])).toBe("Duty Officer");
    expect(nameFor([role("a"), role("b")])).toBe("On calls");
    expect(nameFor([event("a"), event("b")])).toBe("Calendar items");
  });

  it("names each kind when they are mixed", () => {
    expect(nameFor([event("a"), task("b")])).toBe("Calendar items and tasks");
    expect(nameFor([event("a"), task("b"), role("c"), task("d")])).toBe(
      "Calendar items, tasks and on calls",
    );
  });

  it("shows as written once it is a bullet's Markdown", () => {
    expect(textFor([task("a", "Fix *both* pumps")])).toBe(
      "Fix \\*both\\* pumps",
    );
  });
});

it("linkIds groups IDs by field, each once", () => {
  expect(linkIds([task("a"), role("r"), task("b"), task("a")])).toEqual({
    taskIds: ["a", "b"],
    onCallRoleIds: ["r"],
  });
});
