import { describe, expect, it } from "vitest";

import { fixTask, suggestList } from "./fixTask";
import { logTitle, typeLabel, typePlural } from "./kinds";
import { byName, matchesSearch } from "./listing";
import {
  byPlace,
  matchesStowed,
  placesText,
  type Place,
  type Stowed,
} from "./places";

describe("types and the log", () => {
  it("names a type it doesn't know", () => {
    expect(typeLabel("BOX")).toBe("Box");
    expect(typePlural("BOX")).toBe("Boxes");
    expect(typeLabel("ROPE_KIT")).toBe("Rope kit");
  });

  it("says what each kind of entry is", () => {
    const status = "HAS_ISSUE";
    expect(logTitle({ kind: "CHECK", status })).toBe("Checked · Has an issue");
    expect(logTitle({ kind: "STATUS_CHANGE", status })).toBe(
      "Added · Has an issue",
    );
    expect(
      logTitle({ kind: "STATUS_CHANGE", previousStatus: "MISSING", status }),
    ).toBe("Missing → Has an issue");
  });
});

describe("the list", () => {
  const item = (name: string, description = "") => ({
    id: name,
    name,
    description,
  });

  it("is by name, with numbers in order", () => {
    const names = ["HP-11", "hp-9", "Axe"].map((n) => item(n)).sort(byName);
    expect(names.map((n) => n.name)).toEqual(["Axe", "hp-9", "HP-11"]);
  });

  it("is searched by name and description", () => {
    const truck = item("HP-21", "Isuzu crew cab");
    expect(matchesSearch(truck, " hp-2 ")).toBe(true);
    expect(matchesSearch(truck, "ISUZU")).toBe(true);
    expect(matchesSearch(truck, "")).toBe(true);
    expect(matchesSearch(truck, "boat")).toBe(false);
  });
});

describe("the task to fix it", () => {
  const truck = { name: "KMA56", type: "VEHICLE" };
  const fault = {
    status: "OUT_OF_SERVICE",
    comment: "Flat rear tyre",
    by: "Sam Lee",
    at: Date.parse("2026-11-03T03:05:00Z") / 1000,
  };

  it("says what happened, when, who by and why", () => {
    const { title, description } = fixTask(truck, fault);
    expect(title).toBe("Get KMA56 back in service");
    expect(description).toMatch(
      /^KMA56 \(vehicle\) was marked “Out of service” on Tue,? 3 Nov 2026.* 2:05\spm by Sam Lee\.\n\nReason: Flat rear tyre$/,
    );
  });

  it("leaves out a blank reason, and keeps to the title's limit", () => {
    const { title, description } = fixTask(
      { ...truck, name: "x".repeat(200) },
      { ...fault, status: "HAS_ISSUE", comment: "" },
    );
    expect(title).toHaveLength(200);
    expect(description).not.toContain("Reason");
  });

  it("goes on a list named for the type, or else a general one", () => {
    const lists = [
      { name: "Shed" },
      { name: "Maintenance" },
      { name: " vehicles " },
    ];
    expect(suggestList(lists, "VEHICLE")).toBe(lists[2]);
    expect(suggestList(lists, "RADIO")).toBe(lists[1]);
    expect(suggestList(lists.slice(0, 1), "RADIO")).toBeNull();
  });
});

describe("stowage", () => {
  const place = (
    locker: string | null,
    quantity: number | null = 1,
    shelf: string | null = null,
  ): Place => ({ locker, shelf, quantity });
  const item = (name: string, places: Place[], notes = ""): Stowed => ({
    id: name,
    name,
    category: "HAND TOOLS",
    notes,
    places,
  });

  it("says where an item is on one line", () => {
    expect(placesText([place("Locker 2"), place("Locker 10")])).toBe(
      "Locker 2 & 10",
    );
    expect(placesText([place("Locker 2"), place("Cabin")])).toBe(
      "Locker 2 & Cabin",
    );
    expect(placesText([place("Cabin", 1, "Organiser")])).toBe(
      "Cabin (Organiser)",
    );
    expect(placesText([])).toBe("Location not recorded");
    expect(placesText([place(null)])).toBe("Location not recorded");
  });

  it("is grouped by locker in order, then shelf", () => {
    const groups = byPlace([
      item("Torch", [place("Cabin")]),
      item("Screws", [place("Cabin", 1, "Organiser")]),
      item("Bars", []),
      item("Saw", [place("Locker 10")]),
      item("Blanket", [place("Locker 10", 2), place("Locker 2", 3)]),
    ]);
    expect(
      groups.map((g) => [
        g.title,
        g.entries.map((e) => `${e.item.name} ${e.quantity}`),
      ]),
    ).toEqual([
      ["Locker 2", ["Blanket 3"]],
      ["Locker 10", ["Blanket 2", "Saw 1"]],
      ["Cabin", ["Torch 1"]],
      ["Cabin · Organiser", ["Screws 1"]],
      ["Location not recorded", ["Bars null"]],
    ]);
  });

  it("is filtered by every word, in any of its text", () => {
    const saw = item("SAW", [place("Locker 10", 1, "Top")], "Needs fuel");
    expect(matchesStowed(saw, "")).toBe(true);
    expect(matchesStowed(saw, "fuel top tools")).toBe(true);
    expect(matchesStowed(saw, "saw cabin")).toBe(false);
  });
});
