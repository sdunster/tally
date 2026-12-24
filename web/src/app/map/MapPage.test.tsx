import { act, fireEvent, render, screen } from "@testing-library/react";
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
import { describe, expect, it } from "vitest";

import { ViewerContext, type Viewer } from "../../auth/ViewerContext";
import MapPage from "./MapPage";

const pin = (id: string, title: string, more = {}) => ({
  __typename: "MapPin",
  id,
  version: 3,
  type: null,
  title,
  latitude: -34.6,
  longitude: 150.8,
  address: "",
  note: "",
  layer: null,
  photos: [],
  photoAssetIds: [],
  noteIds: ["deleted"],
  notes: [],
  documentIds: [],
  documents: [],
  createdBy: "Sam Lee",
  createdAt: 1,
  updatedBy: null,
  updatedAt: 1,
  ...more,
});
const HAZARDS = { __typename: "MapLayer", id: "h", name: "Hazards" };
const PINS = [
  pin("gate", "Ridge gate"),
  pin("flood", "Causeway", { type: "FLOOD", layer: HAZARDS }),
];

async function open(search = "") {
  const sent: Variables[] = [];
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.operationKind === "mutation") {
        sent.push(variables);
        return new Promise(() => {});
      }
      return Promise.resolve({
        data: {
          mapPin: PINS.find((p) => p.id === variables.id) ?? null,
          tallyLocation: {
            __typename: "TallyLocation",
            id: "u",
            mapLayers: [HAZARDS],
            mapPins: PINS,
            locationShares: [],
            sopNotes: [],
          },
        },
      });
    }),
    store: new Store(new RecordSource()),
  });
  const viewer = { locations: [{ id: "u", name: "Test Unit" }] };
  await act(async () => {
    render(
      <RelayEnvironmentProvider environment={environment}>
        <ViewerContext value={viewer as unknown as Viewer}>
          <MemoryRouter initialEntries={[`/u/map${search}`]}>
            <Suspense>
              <Routes>
                <Route path=":unitId/map" element={<MapPage />} />
              </Routes>
            </Suspense>
          </MemoryRouter>
        </ViewerContext>
      </RelayEnvironmentProvider>,
    );
  });
  return sent;
}

const click = (text: string) =>
  act(async () => fireEvent.click(screen.getByText(text)));

describe("MapPage", () => {
  it("shows only a layer's pins, in the list and on the map", async () => {
    await open("?layer=h");
    expect(screen.getByText("Causeway")).toBeInTheDocument();
    expect(screen.queryByText("Ridge gate")).toBeNull();
    expect(screen.queryByTitle("Ridge gate")).toBeNull();
    expect(screen.getByTitle("Causeway")).toBeInTheDocument();
  });

  it("opens a pin from the map", async () => {
    await open();
    await act(async () => fireEvent.click(screen.getByTitle("Ridge gate")));
    expect(screen.getByRole("heading", { name: "Ridge gate" })).toBeVisible();
  });

  it("saves over the version read, leaving unchanged links alone", async () => {
    const sent = await open("?pin=flood&edit=1");
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: " Low causeway " },
    });
    await click("Hazard");
    await click("Save");
    expect(sent).toEqual([
      {
        id: "flood",
        expectedVersion: 3,
        title: "Low causeway",
        latitude: -34.6,
        longitude: 150.8,
        address: "",
        note: "",
        type: "HAZARD",
        layerId: "h",
        photoAssetIds: null,
        noteIds: null,
        documentIds: null,
      },
    ]);
  });

  it("won't add a pin until it has a place", async () => {
    const sent = await open("?pin=new&layer=h");
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Sandbags" },
    });
    await click("Add pin");
    expect(sent).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("Click the map");
    await click("Use the middle of the map");
    await click("Add pin");
    expect(sent[0]).toMatchObject({ title: "Sandbags", layerId: "h" });
  });
});
