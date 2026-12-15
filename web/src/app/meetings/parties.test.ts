import { describe, expect, it } from "vitest";

import { NOBODY, partyKey, presenterInput } from "./parties";

describe("presenterInput", () => {
  it("says who, nobody, or leaves it to the API for whoever is signed in", () => {
    expect(presenterInput(null)).toEqual({ noPresenter: true });
    expect(presenterInput({ kind: "MEMBER", name: "Me" })).toEqual({});
    expect(presenterInput({ kind: "MEMBER", id: "1", name: "Sam" })).toEqual({
      presenterParty: { personId: "1" },
    });
    expect(presenterInput({ kind: "TEXT", id: null, name: "Council" })).toEqual(
      { presenterParty: { text: "Council" } },
    );
  });
});

it("partyKey tells nobody from someone typed as that", () => {
  expect(partyKey(NOBODY)).not.toBe(
    partyKey({ kind: "TEXT", id: null, name: "Nobody" }),
  );
});
