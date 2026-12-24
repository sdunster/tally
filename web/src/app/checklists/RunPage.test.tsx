import { act, fireEvent, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { RelayEnvironmentProvider } from "react-relay";
import { MemoryRouter, Route, Routes } from "react-router";
import {
  Environment,
  Network,
  RecordSource,
  Store,
  type GraphQLResponse,
  type Variables,
} from "relay-runtime";
import { beforeAll, describe, expect, it } from "vitest";

import { ViewerContext, type Viewer } from "../../auth/ViewerContext";
import RunPage from "./RunPage";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
});

const run = (checked: boolean[], finished = false) => ({
  __typename: "ChecklistRun",
  id: "r",
  checklistId: "c",
  locationId: "u",
  name: "Pre-start",
  itemCount: checked.length,
  checkedCount: checked.filter(Boolean).length,
  startedAt: 1,
  startedBy: "Sam",
  finished,
  finishedAt: finished ? 2 : null,
  finishedBy: finished ? "Sam" : null,
  items: checked.map((c, index) => ({
    index,
    text: `Item ${index}`,
    checked: c,
    checkedAt: c ? 1 : null,
    checkedBy: c ? "API" : null,
  })),
});

interface Sent {
  name: string;
  variables: Variables;
  answer: (data: Record<string, unknown>) => Promise<void>;
  fail: () => Promise<void>;
}

async function open(first: ReturnType<typeof run> | null) {
  const sent: Sent[] = [];
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.name === "RunPageQuery")
        return Promise.resolve({ data: { checklistRun: first } });
      return new Promise<GraphQLResponse>((resolve, reject) =>
        sent.push({
          name: request.name,
          variables,
          answer: (data) =>
            act(async () => resolve({ data } as GraphQLResponse)),
          fail: () => act(async () => reject(new Error("Offline"))),
        }),
      );
    }),
    store: new Store(new RecordSource()),
  });
  const viewer = { name: "Me", locations: [{ id: "u", name: "Test Unit" }] };
  await act(async () => {
    render(
      <RelayEnvironmentProvider environment={environment}>
        <ViewerContext value={viewer as unknown as Viewer}>
          <MemoryRouter initialEntries={["/u/runs/r"]}>
            <Suspense>
              <Routes>
                <Route path=":unitId/runs/:runId" element={<RunPage />} />
              </Routes>
            </Suspense>
          </MemoryRouter>
        </ViewerContext>
      </RelayEnvironmentProvider>,
    );
  });
  return {
    changes: () => sent.filter((s) => s.name !== "RunSessionQuery"),
    reads: () => sent.filter((s) => s.name === "RunSessionQuery"),
  };
}

const boxes = () =>
  screen.getAllByRole<HTMLInputElement>("checkbox").map((b) => b.checked);
const check = (index: number) =>
  act(async () => fireEvent.click(screen.getAllByRole("checkbox")[index]));

describe("RunPage", () => {
  it("shows checks at once and sends them one at a time", async () => {
    const { changes, reads } = await open(run([false, false, false]));
    await check(0);
    await check(2);
    expect(boxes()).toEqual([true, false, true]);
    expect(screen.getByText("2 of 3 checked")).toBeInTheDocument();
    expect(screen.getAllByText(/^Me · Today/)).toHaveLength(2);
    expect(changes().map((c) => c.variables.index)).toEqual([0]);

    // Asked for before the checks, so it doesn't undo them.
    await reads()[0].answer({ checklistRun: run([false, false, false]) });
    expect(boxes()).toEqual([true, false, true]);

    // Someone else checked the second; the third is still on its way.
    await changes()[0].answer({
      setChecklistRunItem: run([true, true, false]),
    });
    expect(boxes()).toEqual([true, true, true]);
    expect(changes().map((c) => c.variables.index)).toEqual([0, 2]);
    await changes()[1].answer({ setChecklistRunItem: run([true, true, true]) });
    expect(screen.getByText("All 3 checked")).toBeInTheDocument();
  });

  it("puts back a check that couldn't be saved, says so and reads it again", async () => {
    const { changes, reads } = await open(run([false]));
    await check(0);
    await changes()[0].fail();
    expect(boxes()).toEqual([false]);
    expect(
      screen.getByText("Couldn't check the item. Offline"),
    ).toBeInTheDocument();
    await reads()[1].answer({ checklistRun: run([false], true) });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText("Not checked")).toBeInTheDocument();
  });

  it("asks before finishing, saying what isn't checked", async () => {
    const { changes } = await open(run([true, false]));
    fireEvent.click(screen.getByText("Finish"));
    const dialog = screen.getByRole("dialog", { name: "Finish “Pre-start”?" });
    expect(dialog).toHaveTextContent("1 item isn't checked.");
    expect(changes()).toEqual([]);
    await act(async () =>
      fireEvent.click(screen.getAllByText("Finish").at(-1)!),
    );
    expect(changes()[0].name).toBe("RunSessionFinishMutation");
    await changes()[0].answer({ finishChecklistRun: run([true, false], true) });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Finished")).toBeInTheDocument();
  });

  it("says when the run has been deleted", async () => {
    await open(null);
    expect(screen.getByText("This checklist run isn't here")).toBeVisible();
  });
});
