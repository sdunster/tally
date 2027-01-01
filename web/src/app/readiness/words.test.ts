import { describe, expect, it } from "vitest";

import { answerText, checkLink, positionText, type Answer } from "./words";

const answer = (fields: Partial<Answer>): Answer => ({
  kind: "YES_NO",
  fuelLevel: null,
  locationText: null,
  position: null,
  passengers: null,
  yes: null,
  ...fields,
});

describe("answerText", () => {
  it("puts each kind in words", () => {
    expect(answerText(answer({ kind: "FUEL", fuelLevel: "QUARTER" }))).toBe(
      "1/4 or below",
    );
    expect(answerText(answer({ yes: false }))).toBe("No");
    expect(
      answerText(answer({ kind: "PASSENGERS", passengers: ["Sam", "Alex"] })),
    ).toBe("Sam, Alex");
    expect(answerText(answer({ kind: "PASSENGERS", passengers: [] }))).toBe(
      "Nobody else",
    );
  });
});

describe("positionText", () => {
  it("says how close it is", () => {
    const p = { latitude: -34.6, longitude: 150.8, accuracy: 12.2 };
    expect(positionText(p)).toBe("-34.60000, 150.80000 (within 13 m)");
  });
});

describe("checkLink", () => {
  it("carries the call sign when there is one", () => {
    expect(checkLink("abc", " SES 59S ")).toBe(
      "https://tally.sdunster.com/readiness/abc?id=SES%2059S",
    );
    expect(checkLink("abc", " ")).toBe(
      "https://tally.sdunster.com/readiness/abc",
    );
  });
});
