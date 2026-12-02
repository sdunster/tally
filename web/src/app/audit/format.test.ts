import { describe, expect, it } from "vitest";

import {
  changedFieldLabels,
  formatValue,
  isLongText,
  verbPhrase,
  viaPhrase,
} from "./format";

const people = new Map<string, string | null>([
  ["p1", "Sam Lee"],
  ["p2", "Alex Wu"],
]);

describe("verbPhrase", () => {
  it("names what an update changed", () => {
    expect(
      verbPhrase({
        action: "updated",
        entityType: "task",
        changes: [{ field: "due_date" }, { field: "title" }],
      }),
    ).toBe("changed the due date and title of the task");
  });

  it("reads a location change as one field", () => {
    expect(changedFieldLabels(["latitude", "longitude"])).toEqual(["location"]);
  });

  it("says where equipment was marked", () => {
    expect(
      verbPhrase({
        action: "status_changed",
        entityType: "equipment",
        changes: [
          { field: "status", before: '"in_service"', after: '"has_issue"' },
        ],
      }),
    ).toBe("marked the equipment has an issue");
  });

  it("summarises a large edit", () => {
    expect(
      verbPhrase({
        action: "updated",
        entityType: "note",
        changes: ["a", "b", "c", "d"].map((field) => ({ field })),
      }),
    ).toBe("changed 4 things about the note");
  });

  it("has words for named actions", () => {
    const phrase = (action: string, entityType = "task") =>
      verbPhrase({ action, entityType, changes: [] });
    expect(phrase("completed")).toBe("completed the task");
    expect(phrase("created", "photo")).toBe("posted a photo");
    expect(phrase("started", "meeting")).toBe("started the meeting");
  });
});

describe("formatValue", () => {
  it("shows people by name, and someone unknown as a former member", () => {
    expect(formatValue("assignee_ids", '["p1","p3"]', people)).toBe(
      "Sam Lee, a former member",
    );
    expect(formatValue("presenter_id", '"p2"', people)).toBe("Alex Wu");
  });

  it("counts attachments", () => {
    expect(formatValue("photo_asset_ids", '["a","b"]', people)).toBe(
      "2 photos",
    );
    expect(formatValue("note_ids", '["a"]', people)).toBe("1 note");
  });

  it("formats dates, statuses, flags and blanks", () => {
    expect(formatValue("due_date", '"2026-11-14"', people)).toMatch(
      /14 Nov 2026/,
    );
    expect(formatValue("status", '"out_of_service"', people)).toBe(
      "Out of service",
    );
    expect(formatValue("phone_can_sms", "true", people)).toBe("Yes");
    expect(formatValue("description", null, people)).toBe("—");
    expect(formatValue("secret", '"[redacted]"', people)).toBe("(hidden)");
  });

  it("formats times stored as Unix seconds", () => {
    expect(formatValue("starts_at", "1767225600", people)).toMatch(/2026/);
  });
});

describe("helpers", () => {
  it("spots long text", () => {
    expect(isLongText(JSON.stringify("short"))).toBe(false);
    expect(isLongText(JSON.stringify("line one\nline two"))).toBe(true);
  });

  it("only mentions how someone was connected when it says something", () => {
    expect(viaPhrase("tally-web")).toBe("on the web");
    expect(viaPhrase("dev")).toBeNull();
    expect(viaPhrase(null)).toBeNull();
  });
});

describe("references", () => {
  it("names the other record, or says it has gone", () => {
    const names = new Map<string, string | null>([["L1", "Vehicles"]]);
    expect(formatValue("list_id", '"L1"', names)).toBe("Vehicles");
    expect(formatValue("folder_id", '"F9"', names)).toBe("one since deleted");
  });
});
