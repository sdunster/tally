import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Suspense } from "react";
import { RelayEnvironmentProvider } from "react-relay";
import { MemoryRouter, Route, Routes } from "react-router";
import {
  Environment,
  Network,
  RecordSource,
  Store,
  type Variables,
} from "relay-runtime";
import { beforeAll, describe, expect, it } from "vitest";

import { ViewerContext, type Viewer } from "../../auth/ViewerContext";
import { MutationFieldError } from "../../lib/relayErrors";
import OnCallPage from "./OnCallPage";

const party = (id: string, name: string, kind = "MEMBER") => ({
  __typename: "Party",
  kind,
  id,
  name,
});
const DUTY = {
  __typename: "OnCallRole",
  id: "duty",
  locationId: "u",
  version: 4,
  name: "Duty Officer",
  description: "First call",
  phone: "0400 111 222",
  membersChangedAt: 1_700_000_000,
  updatedBy: "Priya",
  primaryParty: party("tom", "Tom") as ReturnType<typeof party> | null,
  secondaryParties: [party("priya", "Priya")],
  noteIds: [],
  notes: [],
  documentIds: [],
  documents: [],
};
const UNIT = {
  __typename: "TallyLocation",
  id: "u",
  sopNotes: [],
  members: [
    { personId: "tom", name: "Tom" },
    { personId: "priya", name: "Priya" },
    { personId: "liam", name: "Liam" },
  ],
  sharedContacts: [],
};

async function open(
  search = "",
  {
    role = DUTY,
    mobiles = true,
    refuse,
  }: { role?: typeof DUTY; mobiles?: boolean; refuse?: string } = {},
) {
  const sent: { name: string; variables: Variables }[] = [];
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.operationKind === "mutation") {
        sent.push({ name: request.name, variables });
        if (refuse)
          return Promise.reject(
            new MutationFieldError([
              { message: refuse, extensions: { code: "CONFLICT" } } as object,
            ]),
          );
        return Promise.resolve({
          data: {
            updateOnCallRole: { ...role, version: 5 },
            createOnCallRole: { ...role, id: "new-id", name: "Welfare" },
            deleteOnCallRole: "duty",
          },
        });
      }
      if (request.name === "useMobilesQuery")
        return mobiles
          ? Promise.resolve({
              data: {
                syncRecords: {
                  members: [
                    { id: "u#tom", personId: "tom", mobile: "0491 570 156" },
                    { id: "u#priya", personId: "priya", mobile: null },
                  ],
                  snapshotComplete: true,
                  nextCursor: "x",
                },
              },
            })
          : Promise.reject(new Error("no"));
      if (request.name === "RoleDialogQuery")
        return Promise.resolve({ data: { onCallRole: role } });
      return Promise.resolve({
        data: { tallyLocation: { ...UNIT, onCallRoles: [role] } },
      });
    }),
    store: new Store(new RecordSource()),
    // As in lib/environments.ts.
    getDataID: (value, type) => (type === "Party" ? undefined : value.id),
  });
  await act(async () => {
    render(
      <RelayEnvironmentProvider environment={environment}>
        <ViewerContext.Provider
          value={
            { locations: [{ id: "u", name: "Kiama" }] } as unknown as Viewer
          }
        >
          <MemoryRouter initialEntries={[`/u/u/oncall${search}`]}>
            <Suspense>
              <Routes>
                <Route path="/u/:unitId/oncall" element={<OnCallPage />} />
              </Routes>
            </Suspense>
          </MemoryRouter>
        </ViewerContext.Provider>
      </RelayEnvironmentProvider>,
    );
  });
  return sent;
}

const click = (name: string | RegExp) =>
  act(async () => screen.getByRole("button", { name }).click());

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
});

describe("OnCallPage", () => {
  it("shows who is on call and how to reach them", async () => {
    await open();
    const card = within(screen.getByRole("listitem", { name: "Duty Officer" }));
    expect(
      card.getByRole("link", { name: "Call Tom on 0491 570 156" }),
    ).toHaveAttribute("href", "tel:0491570156");
    expect(card.getByRole("link", { name: "Text Tom" })).toBeInTheDocument();
    expect(card.queryByRole("link", { name: /Call Priya/ })).toBeNull();
    expect(
      card.getByRole("link", { name: "Call Duty Officer on 0400 111 222" }),
    ).toBeInTheDocument();
  });

  it("still shows who is on call when their mobiles can't be read", async () => {
    await open("", { mobiles: false });
    expect(screen.getByText("Tom")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Call Tom/ })).toBeNull();
  });

  it("leaves the people alone when only the details change", async () => {
    // The primary has been deleted, so the API doesn't give them.
    const sent = await open("?role=duty", {
      role: { ...DUTY, primaryParty: null },
    });
    fireEvent.change(screen.getByLabelText("Phone"), {
      target: { value: " " },
    });
    await click("Save");
    expect(sent).toEqual([
      {
        name: "RoleEditorDetailsMutation",
        variables: {
          id: "duty",
          expectedVersion: 4,
          name: "Duty Officer",
          description: "First call",
          phone: null,
          noteIds: null,
          documentIds: null,
        },
      },
    ]);
  });

  it("swaps the primary, keeping the role's details", async () => {
    const sent = await open("?people=duty");
    await click("Swap Tom for someone else");
    await click("Liam");
    await click("Save");
    expect(sent).toHaveLength(1);
    expect(sent[0].variables).toMatchObject({
      expectedVersion: 4,
      name: "Duty Officer",
      description: "First call",
      phone: "0400 111 222",
      primaryParty: { personId: "liam" },
      secondaryParties: [{ personId: "priya" }],
    });
    // It closes.
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("empties a role", async () => {
    const sent = await open("?people=duty");
    await click("Take Priya off");
    await click("Take Tom off");
    await click("Save");
    expect(sent[0].variables).toMatchObject({
      primaryParty: null,
      secondaryParties: [],
    });
  });

  it("offers the latest when someone else changed it first", async () => {
    await open("?people=duty", { refuse: "Changed by someone else." });
    await click("Make Priya primary");
    await click("Save");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Changed by someone else.",
    );
    await click("Discard mine and show the latest");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Make Priya primary" }),
    ).toBeInTheDocument();
  });

  it("lists a new role, and stops listing a deleted one", async () => {
    await open("?role=new");
    fireEvent.change(screen.getByLabelText("Role"), {
      target: { value: "Welfare" },
    });
    await click("Add role");
    expect(
      screen.getByRole("listitem", { name: "Welfare" }),
    ).toBeInTheDocument();
    await act(async () =>
      screen.getByRole("link", { name: "Edit Duty Officer" }).click(),
    );
    await click("Delete Duty Officer");
    await click("Delete it");
    expect(screen.queryByRole("listitem", { name: "Duty Officer" })).toBeNull();
  });
});
