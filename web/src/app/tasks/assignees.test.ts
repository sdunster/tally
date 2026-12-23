import { describe, expect, it } from "vitest";

import type { Party } from "../meetings/parties";
import { assigneeLabel, sameParties } from "./assignees";

const me: Party = { kind: "MEMBER", id: "me", name: "Alex Kim" };
const sam: Party = { kind: "MEMBER", id: "sam", name: "Sam Lee" };
const council: Party = { kind: "TEXT", id: null, name: "Council" };

describe("assigneeLabel", () => {
  it("puts you first, and counts past two", () => {
    expect(assigneeLabel([], false, "me")).toBeNull();
    expect(assigneeLabel([sam], false, "me")).toBe("Sam Lee");
    expect(assigneeLabel([sam, me], true, "me")).toBe("You, Sam Lee");
    expect(assigneeLabel([sam, council, me], true, "me")).toBe("You +2");
  });
});

describe("sameParties", () => {
  it("ignores the order", () => {
    expect(sameParties([sam, council], [council, sam])).toBe(true);
    expect(sameParties([sam], [me])).toBe(false);
    expect(sameParties([sam], [sam, me])).toBe(false);
  });
});
