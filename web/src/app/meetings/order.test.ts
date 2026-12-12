import { expect, it } from "vitest";

import { moved } from "./order";

it("moves one, and leaves the list alone when there is nowhere to go", () => {
  const ids = ["a", "b", "c"];
  expect(moved(ids, 0, 2)).toEqual(["b", "c", "a"]);
  expect(moved(ids, 2, 0)).toEqual(["c", "a", "b"]);
  expect(moved(ids, 1, 1)).toBe(ids);
  expect(moved(ids, 2, 3)).toBe(ids);
  expect(moved(ids, -1, 0)).toBe(ids);
});
