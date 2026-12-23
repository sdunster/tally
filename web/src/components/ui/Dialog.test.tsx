import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { RelayEnvironmentProvider } from "react-relay";
import { Environment, Network, RecordSource, Store } from "relay-runtime";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { Popover } from "./Dialog";

// jsdom may have no modal dialogs.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
});

const environment = new Environment({
  network: Network.create(() => Promise.reject(new Error("No network"))),
  store: new Store(new RecordSource()),
});

const show = (ui: ReactNode) =>
  render(
    <RelayEnvironmentProvider environment={environment}>
      {ui}
    </RelayEnvironmentProvider>,
  );

function clickOn(el: Element) {
  fireEvent.pointerDown(el);
  fireEvent.click(el);
}

describe("Popover", () => {
  it("closes on a click outside, but not on one inside", () => {
    const onClose = vi.fn();
    show(
      <Popover title="Owner" anchor="--a" onClose={onClose}>
        <p>Inside</p>
      </Popover>,
    );
    clickOn(screen.getByText("Inside"));
    expect(onClose).not.toHaveBeenCalled();
    // A click on the backdrop lands on the dialog itself.
    clickOn(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("stays open when text selected inside is let go of outside", () => {
    const onClose = vi.fn();
    show(
      <Popover title="Owner" onClose={onClose}>
        <p>Inside</p>
      </Popover>,
    );
    fireEvent.pointerDown(screen.getByText("Inside"));
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps a form open on a click outside it, and the one it came from", () => {
    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    show(
      <Popover title="Tasks" onClose={closeOuter}>
        <Popover title="New task" keeps onClose={closeInner}>
          <p>Form</p>
        </Popover>
      </Popover>,
    );
    clickOn(screen.getByRole("dialog", { name: "New task" }));
    expect(closeInner).not.toHaveBeenCalled();
    expect(closeOuter).not.toHaveBeenCalled();
  });

  it("stays open when one opened from inside it is closed", () => {
    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    show(
      <Popover title="Task" onClose={closeOuter}>
        <Popover title="Photo" onClose={closeInner}>
          <p>Photo</p>
        </Popover>
      </Popover>,
    );
    const inner = screen.getByRole("dialog", { name: "Photo" });
    fireEvent(inner, new Event("cancel", { cancelable: true }));
    fireEvent(inner, new Event("close"));
    expect(closeInner).toHaveBeenCalled();
    expect(closeOuter).not.toHaveBeenCalled();
  });
});
