import { describe, expect, it } from "vitest";

import { fromInput, meetingText, timerText } from "./time";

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

describe("meetingText", () => {
  const at = (time: string) => fromInput(`2026-12-01T${time}`)!;
  const now = new Date(2026, 11, 1);
  const startsAt = at("19:00");

  it("is when it is planned for, until it starts", () => {
    expect(meetingText({ startsAt }, now)).toBe("Today, 7:00 pm");
  });

  it("is when it really started and finished from then on", () => {
    const startedAt = at("19:05");
    expect(meetingText({ startsAt, startedAt }, now)).toBe("Today, 7:05 pm");
    expect(
      meetingText({ startsAt, startedAt, finishedAt: at("20:30") }, now),
    ).toBe("Today, 7:05 pm – 8:30 pm");
  });
});
