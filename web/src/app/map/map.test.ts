import { describe, expect, it } from "vitest";

import { layerColor, wrapped } from "./geo";
import { pinTypeInfo } from "./pinTypes";
import { agoText, initials, isLate, movingText } from "./shareText";

describe("geo", () => {
  it("brings a longitude from another turn of the world back in range", () => {
    expect(wrapped({ latitude: -33, longitude: 511 }).longitude).toBe(151);
    expect(wrapped({ latitude: -33, longitude: -209 }).longitude).toBe(151);
    expect(wrapped({ latitude: 95, longitude: 151 }).latitude).toBe(90);
  });

  it("colours pins by their layer's place, as the app does", () => {
    const layers = [{ id: "a" }, { id: "b" }];
    expect(layerColor(layers, "a")).toBe("#2B6CD4");
    expect(layerColor(layers, "b")).toBe("#2E9E4F");
    expect(layerColor(layers, null)).toBe(layerColor(layers, "deleted"));
  });
});

it("gives a pin type it doesn't know a flag, and a plain pin none", () => {
  expect(pinTypeInfo("VOLCANO")?.label).toBe("Other");
  expect(pinTypeInfo(null)).toBeNull();
});

describe("shared positions", () => {
  it("says how old and how fast", () => {
    expect(agoText(1000, 1030)).toBe("just now");
    expect(agoText(1000, 1000 + 65 * 60)).toBe("1 h 5 min ago");
    expect(movingText(12, 40)).toBe("Moving NE at 43 km/h");
    expect(movingText(0.2, 40)).toBeNull();
    expect(isLate(1000, 60, 1080)).toBe(false);
    expect(isLate(1000, 60, 1100)).toBe(true);
  });

  it("shortens names to initials", () => {
    expect(initials("Sam Lee")).toBe("SL");
    expect(initials("Alex")).toBe("A");
  });
});
