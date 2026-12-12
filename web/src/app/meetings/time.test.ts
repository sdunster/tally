import { describe, expect, it } from "vitest";

import { timerText } from "./time";

describe("timerText", () => {
  it("shows minutes and seconds for the first hour", () => {
    expect(timerText(100, 100)).toBe("0:00");
    expect(timerText(100, 165)).toBe("1:05");
    expect(timerText(0, 3599)).toBe("59:59");
  });

  it("shows hours and minutes from then on", () => {
    expect(timerText(0, 3600)).toBe("1:00");
    expect(timerText(0, 3600 + 5 * 60 + 59)).toBe("1:05");
    expect(timerText(0, 10 * 3600)).toBe("10:00");
  });

  it("starts at nothing when this computer's clock is behind", () => {
    expect(timerText(100, 90)).toBe("0:00");
  });
});
