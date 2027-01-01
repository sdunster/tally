import { act, fireEvent, render, screen } from "@testing-library/react";
import { Suspense, type ReactNode } from "react";
import {
  graphql,
  RelayEnvironmentProvider,
  useLazyLoadQuery,
} from "react-relay";
import { MemoryRouter } from "react-router";
import {
  Environment,
  Network,
  RecordSource,
  Store,
  type Variables,
} from "relay-runtime";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { ViewerContext } from "../../auth/ViewerContext";
import type { EquipmentFormsTestQuery } from "./__generated__/EquipmentFormsTestQuery.graphql";
import EquipmentForm from "./EquipmentForm";
import LogDialog from "./LogDialog";

const TRUCK = {
  __typename: "Equipment",
  id: "truck",
  version: 4,
  // Not one this page knows.
  type: "HOVERCRAFT",
  name: "KMA56",
  description: "Crew cab",
  photos: [],
  noteIds: ["deleted", "n"],
  notes: [{ __typename: "Note", id: "n", title: "Pre-start" }],
  documentIds: [],
  documents: [],
};

async function show(children: ReactNode) {
  const sent: Variables[] = [];
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.operationKind !== "mutation")
        return Promise.resolve({ data: { equipment: TRUCK } });
      sent.push(variables);
      return Promise.resolve({
        data: {
          updateEquipment: null,
          changeEquipmentStatus: null,
          checkEquipment: null,
        },
      });
    }),
    store: new Store(new RecordSource()),
  });
  await act(async () => {
    render(
      <MemoryRouter>
        <ViewerContext
          value={{
            name: "Alex Kim",
            userEmail: "alex@example.com",
            isDev: false,
            isSuper: false,
            instances: [],
            locations: [],
          }}
        >
          <RelayEnvironmentProvider environment={environment}>
            <Suspense>{children}</Suspense>
          </RelayEnvironmentProvider>
        </ViewerContext>
      </MemoryRouter>,
    );
  });
  return sent;
}

const press = (name: string) =>
  act(async () => screen.getByRole("button", { name }).click());

describe("EquipmentForm", () => {
  function Form({ onSaved }: { onSaved: () => void }) {
    const { equipment } = useLazyLoadQuery<EquipmentFormsTestQuery>(
      graphql`
        query EquipmentFormsTestQuery {
          equipment(id: "truck") {
            ...EquipmentForm_equipment
          }
        }
      `,
      {},
    );
    return (
      equipment && (
        <EquipmentForm
          equipment={equipment}
          unitId="u"
          cancelTo="/"
          onSaved={onSaved}
        />
      )
    );
  }

  it("leaves out what wasn't changed, and a type it doesn't know", async () => {
    const onSaved = vi.fn();
    const sent = await show(<Form onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "" },
    });
    await press("Save");
    expect(sent).toEqual([
      {
        id: "truck",
        expectedVersion: 4,
        name: "KMA56",
        // Empty clears it.
        description: "",
        // Relay's way of leaving an argument out.
        type: null,
        photoAssetIds: null,
        noteIds: null,
        documentIds: null,
      },
    ]);
    expect(onSaved).toHaveBeenCalledWith("truck", null);
  });

  it("keeps a link to a deleted note when unlinking another", async () => {
    const sent = await show(<Form onSaved={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Unlink Pre-start"));
    await press("Save");
    expect(sent[0].noteIds).toEqual(["deleted"]);
  });
});

describe("LogDialog", () => {
  beforeAll(() => {
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  });

  const dialog = (mode: "status" | "check", onSaved: () => void) => (
    <LogDialog
      mode={mode}
      id="truck"
      name="KMA56"
      status="IN_SERVICE"
      borrowing={undefined}
      onSaved={onSaved}
      onClose={vi.fn()}
    />
  );

  it("changes the status only with a reason", async () => {
    const onSaved = vi.fn();
    const sent = await show(dialog("status", onSaved));
    await press("Change status");
    expect(screen.getByRole("alert")).toHaveTextContent("Choose");
    fireEvent.click(screen.getByLabelText(/Out of service/));
    await press("Change status");
    expect(screen.getByRole("alert")).toHaveTextContent("Say why");
    expect(sent).toEqual([]);

    fireEvent.change(screen.getByLabelText(/^Why/), {
      target: { value: " Flat tyre " },
    });
    await press("Change status");
    const change = { status: "OUT_OF_SERVICE", comment: "Flat tyre" };
    expect(sent).toEqual([{ id: "truck", ...change }]);
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ ...change, by: "Alex Kim" }),
    );
  });

  it("logs a check without a comment", async () => {
    const onSaved = vi.fn();
    const sent = await show(dialog("check", onSaved));
    await press("Log check");
    expect(sent).toEqual([{ id: "truck", comment: null }]);
    expect(onSaved).toHaveBeenCalled();
  });
});
