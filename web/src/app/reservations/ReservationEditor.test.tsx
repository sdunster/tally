import { act, fireEvent, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import {
  graphql,
  RelayEnvironmentProvider,
  useLazyLoadQuery,
} from "react-relay";
import {
  Environment,
  Network,
  RecordSource,
  Store,
  type Variables,
} from "relay-runtime";
import { describe, expect, it, vi } from "vitest";

import type { ReservationEditorTestQuery } from "./__generated__/ReservationEditorTestQuery.graphql";
import ReservationEditor from "./ReservationEditor";

const ME = { kind: "MEMBER", id: "me", name: "Alex Kim" };

// Over, for a member and with equipment that have both been deleted since.
const RESERVATION = {
  __typename: "EquipmentReservation",
  id: "r",
  version: 4,
  startTime: 1_700_000_040,
  endTime: 1_700_003_640,
  equipmentIds: ["truck", "gone"],
  reservedForMemberIds: ["deleted"],
  reservedForParties: [],
  description: "Training",
};

async function open(existing: boolean) {
  const sent: Variables[] = [];
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.operationKind === "mutation") {
        sent.push(variables);
        return Promise.resolve({
          data: {
            createEquipmentReservation: null,
            updateEquipmentReservation: null,
          },
        });
      }
      return Promise.resolve({
        data: {
          tallyLocation: {
            __typename: "TallyLocation",
            id: "u",
            equipment: [
              {
                __typename: "Equipment",
                id: "truck",
                name: "Truck",
                status: "IN_SERVICE",
              },
            ],
            equipmentReservationConflicts: [],
          },
          equipmentReservation: RESERVATION,
        },
      });
    }),
    store: new Store(new RecordSource()),
  });
  function Form() {
    const data = useLazyLoadQuery<ReservationEditorTestQuery>(
      graphql`
        query ReservationEditorTestQuery {
          tallyLocation(id: "u") {
            ...ReservationEditor_unit
          }
          equipmentReservation(id: "r") {
            ...ReservationEditor_reservation
          }
        }
      `,
      {},
    );
    return (
      <ReservationEditor
        unit={data.tallyLocation}
        reservation={existing ? (data.equipmentReservation ?? null) : null}
        unitId="u"
        endingAfter={0}
        me={ME}
        onDone={vi.fn()}
      />
    );
  }
  await act(async () => {
    render(
      <RelayEnvironmentProvider environment={environment}>
        <Suspense>
          <Form />
        </Suspense>
      </RelayEnvironmentProvider>,
    );
  });
  const press = (name: string) =>
    act(async () => screen.getByRole("button", { name }).click());
  return { sent, press };
}

describe("ReservationEditor", () => {
  it("leaves out who it is for and its times when they are unchanged", async () => {
    const { sent, press } = await open(true);
    fireEvent.change(screen.getByLabelText("Details"), {
      target: { value: " Night training " },
    });
    await press("Save");
    expect(sent).toEqual([
      {
        id: "r",
        expectedVersion: 4,
        equipmentIds: ["truck", "gone"],
        description: "Night training",
        // Null leaves each as it is.
        startTime: null,
        endTime: null,
        reservedForParties: null,
      },
    ]);
  });

  it("reserves for whoever is signed in to begin with", async () => {
    const { sent, press } = await open(false);
    await press("Reserve");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose some equipment.",
    );
    fireEvent.click(screen.getByLabelText("Truck"));
    await press("Reserve");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      unitId: "u",
      equipmentIds: ["truck"],
      reservedForParties: [{ personId: "me" }],
    });
    expect(sent[0].endTime - sent[0].startTime).toBe(2 * 3600);
  });

  it("moves the end along with the start", async () => {
    await open(false);
    fireEvent.change(screen.getByLabelText("Starts"), {
      target: { value: "2030-06-01T09:30" },
    });
    expect(screen.getByLabelText("Ends")).toHaveValue("2030-06-01T11:30");
  });
});
