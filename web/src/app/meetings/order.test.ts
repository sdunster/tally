import { describe, expect, it } from "vitest";

import { moved, placed } from "./order";

it("moves one, and leaves the list alone when there is nowhere to go", () => {
  const ids = ["a", "b", "c"];
  expect(moved(ids, 0, 2)).toEqual(["b", "c", "a"]);
  expect(moved(ids, 2, 0)).toEqual(["c", "a", "b"]);
  expect(moved(ids, 1, 1)).toBe(ids);
  expect(moved(ids, 2, 3)).toBe(ids);
  expect(moved(ids, -1, 0)).toBe(ids);
});

describe("placed", () => {
  it("puts one before or after another", () => {
    expect(placed(["a", "b", "c"], "a", "c", 0)).toEqual(["b", "a", "c"]);
    expect(placed(["a", "b", "c"], "a", "c", 1)).toEqual(["b", "c", "a"]);
    expect(placed(["a", "b", "c"], "c", "a", 1)).toEqual(["a", "c", "b"]);
  });

  it("changes nothing beside itself", () => {
    expect(placed(["a", "b"], "b", "b", 0)).toEqual(["a", "b"]);
  });
});
