import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Party } from "../parties";
import BulletBody from "./BulletBody";
import { DocContext, type DocTools } from "./DocContext";

const sam: Party = { kind: "MEMBER", id: "1", name: "Sam Green" };

function show(owner: Party | null, active: boolean, text = "Roster") {
  const tools = {
    active: active ? "t1" : null,
    activate: () => {},
    people: [],
  } as unknown as DocTools;
  return render(
    <DocContext value={tools}>
      <BulletBody
        place="t1"
        text={text}
        onText={() => {}}
        untitled=""
        owner={owner}
        onOwner={async () => true}
        attachments={[]}
        onAttach={() => {}}
        onFiles={() => {}}
        onEnter={() => {}}
        onEmptyBackspace={() => {}}
      />
    </DocContext>,
  ).container;
}

describe("whose a bullet is", () => {
  it("is shown after the text", () => {
    expect(show(sam, false).textContent).toContain("— Sam Green");
  });

  it("is left out for nobody, with its dash", () => {
    expect(show(null, false).textContent).toBe("Roster");
    expect(show(null, false, "Roster\n\nMore").textContent).not.toContain("—");
  });

  it("says nobody while it is written in, to be changed", () => {
    expect(show(null, true).textContent).toContain("— nobody");
    expect(screen.getByRole("button", { name: "nobody" })).toBeInTheDocument();
  });
});
