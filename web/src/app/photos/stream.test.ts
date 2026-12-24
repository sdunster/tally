import { describe, expect, it } from "vitest";

import {
  appendPage,
  expiresText,
  groupByDay,
  insertPhoto,
  refreshNewest,
  remainingText,
  type Photo,
  type PhotoPage,
} from "./stream";

const photo = (sortTime: number, id = `p${sortTime}`): Photo => ({
  id,
  sortTime,
  takenAt: null,
  createdAt: sortTime,
  createdBy: null,
  expiresAt: 0,
  thumbUrl: null,
  fullUrl: null,
});
const page = (times: number[], more = false): PhotoPage => ({
  nodes: times.map((t) => photo(t)),
  endCursor: String(times.at(-1)),
  hasNextPage: more,
});
const times = (p: PhotoPage) => p.nodes.map((n) => n.sortTime);

describe("the unit's photos", () => {
  it("puts an added photo in its place, once", () => {
    const added = insertPhoto(page([9, 5, 1]), photo(4));
    expect(times(added)).toEqual([9, 5, 4, 1]);
    expect(times(insertPhoto(added, photo(4)))).toEqual([9, 5, 4, 1]);
  });

  it("adds a page after it without repeating photos", () => {
    const both = appendPage(page([9, 8], true), page([8, 7]));
    expect(times(both)).toEqual([9, 8, 7]);
    expect(both).toMatchObject({ endCursor: "7", hasNextPage: false });
  });

  it("keeps older photos when the newest are read again", () => {
    // 10 has been added and 8 hidden.
    const fresh = refreshNewest(
      page([9, 8, 7, 6], true),
      page([10, 9, 7], true),
    );
    expect(times(fresh)).toEqual([10, 9, 7, 6]);
    expect(fresh.endCursor).toBe("6");
  });

  it("starts again when too many were added to join up", () => {
    const fresh = refreshNewest(page([3, 2], true), page([9, 8], true));
    expect(times(fresh)).toEqual([9, 8]);
    expect(fresh.endCursor).toBe("8");
  });

  it("groups by day", () => {
    const at = (day: number) => new Date(2026, 11, day, 12).getTime() / 1000;
    const days = groupByDay(
      [photo(at(23), "a"), photo(at(23), "b"), photo(at(22)), photo(at(20))],
      new Date(2026, 11, 23, 18),
    );
    expect(days.map((d) => [d.title, d.photos.length])).toEqual([
      ["Today", 2],
      ["Yesterday", 1],
      ["Sunday 20 December", 1],
    ]);
  });

  it("words what is left", () => {
    expect(expiresText(86_400 * 2, 0)).toBe("Expires in 2 days");
    expect(expiresText(1800, 0)).toBe("Expires in 1 hour");
    expect(remainingText(50)).toBeNull();
    expect(remainingText(1)).toBe("This unit can add 1 more photo today.");
    expect(remainingText(0)).toMatch(/Try again tomorrow/);
  });
});
