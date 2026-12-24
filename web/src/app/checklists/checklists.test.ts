import { describe, expect, it } from "vitest";

import {
  addItems,
  draftItems,
  itemTexts,
  MAX_ITEM,
  MAX_ITEMS,
  moveItem,
  splitItems,
} from "./items";
import { byLine, doneBy, progressLabel, uncheckedWarning } from "./runs";

const texts = (items: readonly { text: string }[]) => items.map((i) => i.text);

describe("items", () => {
  it("splits pasted lines, without their bullets, numbers and tick boxes", () => {
    expect(
      splitItems("Tyres\n\n  Lights \r\n- Fuel\n1. Oil\n- [ ] Radio\n[x] Keys"),
    ).toEqual(["Tyres", "Lights", "Fuel", "Oil", "Radio", "Keys"]);
    expect(splitItems("-5 degrees?\n4WD engaged")).toEqual([
      "-5 degrees?",
      "4WD engaged",
    ]);
    expect(splitItems("x".repeat(MAX_ITEM + 5))[0]).toHaveLength(MAX_ITEM);
  });

  it("adds to the end, up to the limit", () => {
    expect(texts(addItems(draftItems(["a"]), "b\nc"))).toEqual(["a", "b", "c"]);
    const nearlyFull = draftItems(Array<string>(MAX_ITEMS - 1).fill("x"));
    expect(addItems(nearlyFull, "b\nc")).toHaveLength(MAX_ITEMS);
  });

  it("moves an item, and not off either end", () => {
    const items = draftItems(["a", "b", "c"]);
    expect(texts(moveItem(items, 0, 1))).toEqual(["b", "a", "c"]);
    expect(texts(moveItem(items, 2, -1))).toEqual(["a", "c", "b"]);
    expect(moveItem(items, 0, -1)).toBe(items);
    expect(moveItem(items, 2, 1)).toBe(items);
  });

  it("saves trimmed items, without blank ones", () => {
    expect(itemTexts(draftItems([" a ", "  ", "b"]))).toEqual(["a", "b"]);
  });
});

describe("runs", () => {
  const run = (checkedCount: number) => ({ itemCount: 3, checkedCount });

  it("says how far through a run is, and what is left", () => {
    expect(progressLabel(run(3))).toBe("All 3 checked");
    expect(progressLabel(run(1))).toBe("1 of 3 checked");
    expect(uncheckedWarning(run(3))).toBeNull();
    expect(uncheckedWarning(run(2))).toBe("1 item isn't checked.");
    expect(uncheckedWarning(run(1))).toBe("2 items aren't checked.");
  });

  it("says who and when, or just when for someone no longer known", () => {
    const now = new Date(2026, 10, 3, 15);
    const at = new Date(2026, 10, 3, 14, 5).getTime() / 1000;
    expect(byLine("Sam", at, now)).toBe("Sam · Today, 2:05 pm");
    expect(byLine(null, at, now)).toBe("Today, 2:05 pm");
    expect(doneBy("Started", "Sam", at, now)).toBe(
      "Started by Sam · Today, 2:05 pm",
    );
    expect(doneBy("Started", null, at, now)).toBe("Started · Today, 2:05 pm");
  });
});
