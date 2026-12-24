import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RelayEnvironmentProvider } from "react-relay";
import { MemoryRouter } from "react-router";
import {
  Environment,
  Network,
  RecordSource,
  Store,
  type Variables,
} from "relay-runtime";
import { beforeEach, describe, expect, it } from "vitest";

import { MutationFieldError } from "../../lib/relayErrors";
import { drafts } from "./drafts";
import Editor from "./Editor";

const saved = {
  name: "Pre-start",
  description: "Weekly",
  items: ["Tyres", "Lights", "Fuel"],
  version: 3,
};

/** The API, where someone else has since made version 4 of the checklist. */
function open(checklist: { id: string; saved: typeof saved } | null) {
  const sent: Variables[] = [];
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.operationKind === "query")
        return Promise.resolve({
          data: {
            checklist: { ...saved, id: "c", items: ["Theirs"], version: 4 },
          },
        });
      sent.push(variables);
      if (variables.expectedVersion === 3) {
        const conflict = { message: "", extensions: { code: "CONFLICT" } };
        return Promise.reject(new MutationFieldError([conflict]));
      }
      return new Promise(() => {});
    }),
    store: new Store(new RecordSource()),
  });
  const { unmount } = render(
    <RelayEnvironmentProvider environment={environment}>
      <MemoryRouter>
        <Editor unitId="u" checklist={checklist} />
      </MemoryRouter>
    </RelayEnvironmentProvider>,
  );
  return { sent, unmount };
}

const shown = () =>
  screen
    .queryAllByLabelText<HTMLInputElement>(/^Item \d+$/)
    .map((i) => i.value);

beforeEach(() => drafts.clear());

describe("Editor", () => {
  it("makes a checklist of what is typed, pasted and not yet added", async () => {
    const user = userEvent.setup();
    const { sent } = open(null);
    expect(screen.getByText("Save")).toBeDisabled();
    await user.type(screen.getByLabelText("Name"), "Lock up");
    await user.type(screen.getByLabelText("New item"), "Lights off{Enter}");
    await user.paste("- Doors\n- Gate\n");
    expect(shown()).toEqual(["Lights off", "Doors", "Gate"]);
    await user.type(screen.getByLabelText("New item"), "Alarm");
    await user.click(screen.getByText("Save"));
    expect(sent).toEqual([
      {
        unitId: "u",
        name: "Lock up",
        description: null,
        items: ["Lights off", "Doors", "Gate", "Alarm"],
      },
    ]);
  });

  it("moves and removes items, keeping the keyboard with them", async () => {
    const user = userEvent.setup();
    open({ id: "c", saved });
    await user.click(screen.getByLabelText("Move Tyres down"));
    expect(shown()).toEqual(["Lights", "Tyres", "Fuel"]);
    expect(screen.getByLabelText("Move Tyres down")).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(shown()).toEqual(["Lights", "Fuel", "Tyres"]);
    expect(screen.getByLabelText("Move Tyres up")).toHaveFocus();
    await user.click(screen.getByLabelText("Remove Fuel"));
    expect(shown()).toEqual(["Lights", "Tyres"]);
    expect(screen.getByLabelText("Remove Tyres")).toHaveFocus();
  });

  it("asks which to keep when someone else changed it first", async () => {
    const { sent } = open({ id: "c", saved });
    const name = screen.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Mine" } });
    await act(async () => screen.getByText("Save").click());
    await act(async () => (await screen.findByText("Keep mine")).click());
    expect(sent.map((v) => [v.expectedVersion, v.name])).toEqual([
      [3, "Mine"],
      [4, "Mine"],
    ]);
  });

  it("can take what someone else changed it to", async () => {
    open({ id: "c", saved });
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Mine" },
    });
    await act(async () => screen.getByText("Save").click());
    fireEvent.click(await screen.findByText("Use theirs"));
    expect(screen.getByLabelText("Name")).toHaveValue("Pre-start");
    expect(shown()).toEqual(["Theirs"]);
  });

  it("keeps an edit left without saving, until it is discarded", () => {
    const first = open({ id: "c", saved });
    fireEvent.click(screen.getByLabelText("Remove Tyres"));
    first.unmount();
    open({ id: "c", saved });
    expect(shown()).toEqual(["Lights", "Fuel"]);
    fireEvent.click(screen.getByText("Discard them"));
    expect(shown()).toEqual(saved.items);
    expect(drafts.size).toBe(0);
  });
});
