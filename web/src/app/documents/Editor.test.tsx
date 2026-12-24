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

import { drafts } from "./drafts";
import Editor from "./Editor";

const saved = { title: "Plan", content: "Old", folderId: null, version: 3 };

function open() {
  const sent: Variables[] = [];
  const environment = new Environment({
    network: Network.create((_, variables) => {
      sent.push(variables);
      return new Promise(() => {});
    }),
    store: new Store(new RecordSource()),
  });
  const { unmount } = render(
    <RelayEnvironmentProvider environment={environment}>
      <MemoryRouter>
        <Editor
          unitId="u"
          document={{ id: "d", saved }}
          folders={[{ id: "f", name: "Vehicles" }]}
          initial={saved}
        />
      </MemoryRouter>
    </RelayEnvironmentProvider>,
  );
  return { sent, unmount, text: () => screen.getByLabelText("Note") };
}

beforeEach(() => drafts.clear());

describe("Editor", () => {
  it("sends the edit with the version it was made to", async () => {
    const { sent, text } = open();
    fireEvent.change(text(), { target: { value: "New" } });
    fireEvent.change(screen.getByLabelText("Folder"), {
      target: { value: "f" },
    });
    await act(async () => screen.getByText("Save").click());
    expect(sent).toEqual([
      {
        id: "d",
        expectedVersion: 3,
        title: "Plan",
        content: "New",
        folderId: "f",
      },
    ]);
  });

  it("keeps an edit left without saving, until it is discarded", () => {
    const first = open();
    fireEvent.change(first.text(), { target: { value: "Half done" } });
    first.unmount();
    const second = open();
    expect(second.text()).toHaveValue("Half done");
    fireEvent.click(screen.getByText("Discard them"));
    expect(second.text()).toHaveValue("Old");
    expect(drafts.size).toBe(0);
  });

  it("starts the next item of a list on Return, and formats", async () => {
    const user = userEvent.setup();
    const { text } = open();
    await user.clear(text());
    await user.type(text(), "- one{Enter}two");
    expect(text()).toHaveValue("- one\n- two");
    await user.tripleClick(text());
    (text() as HTMLTextAreaElement).setSelectionRange(8, 11);
    await user.click(screen.getByLabelText("Bold"));
    expect(text()).toHaveValue("- one\n- **two**");
  });
});
