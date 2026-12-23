import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Suspense } from "react";
import { RelayEnvironmentProvider } from "react-relay";
import { MemoryRouter, Route, Routes } from "react-router";
import { Environment, Network, RecordSource, Store } from "relay-runtime";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { ViewerContext, type Viewer } from "../../auth/ViewerContext";
import PhotosPage from "./PhotosPage";
import PhotoUploadsProvider from "./PhotoUploadsProvider";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
  // Vitest's own can't read jsdom's files.
  let made = 0;
  URL.createObjectURL = () => `blob:${++made}`;
  URL.revokeObjectURL = () => {};
});

const jpeg = (name: string) =>
  new File([Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 0, 2])], name);

async function open(remaining = 100) {
  const mutations: string[] = [];
  const environment = new Environment({
    network: Network.create((request) => {
      if (request.operationKind === "mutation") {
        mutations.push(request.name);
        // Never answered: these tests are about what is asked for.
        return new Promise(() => {});
      }
      return Promise.resolve({
        data: {
          tallyViewer: { member: { id: "me" } },
          tallyLocation: {
            id: "u",
            photoUploadsRemainingToday: remaining,
            members: [],
            sopNotes: [],
            photos: { nodes: [], endCursor: null, hasNextPage: false },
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
          <PhotoUploadsProvider>
            <MemoryRouter initialEntries={["/u/photos"]}>
              <Suspense>
                <Routes>
                  <Route path=":unitId/photos" element={<PhotosPage />} />
                </Routes>
              </Suspense>
            </MemoryRouter>
          </PhotoUploadsProvider>
        </ViewerContext>
      </RelayEnvironmentProvider>,
    );
  });
  return mutations;
}

function drop(files: File[]) {
  const event = createEvent.drop(document.body, {
    dataTransfer: { types: ["Files"], files },
  });
  fireEvent(document.body, event);
  // Or the browser would leave the page to open the file.
  expect(event.defaultPrevented).toBe(true);
}

describe("PhotosPage", () => {
  it("asks before uploading dropped photos, saying who will see them", async () => {
    const mutations = await open();
    drop([jpeg("a.jpg"), jpeg("b.jpg"), new File(["hi"], "notes.txt")]);
    const dialog = await screen.findByRole("dialog", {
      name: "Upload 2 photos?",
    });
    expect(dialog).toHaveTextContent("shared with Test Unit");
    expect(dialog).toHaveTextContent("“notes.txt” isn't a JPEG");
    expect(mutations).toEqual([]);

    fireEvent.click(screen.getByText("Upload 2 photos"));
    await waitFor(() =>
      expect(mutations).toEqual(["assetUploadCreateMutation"]),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Adding 2 photos…")).toBeInTheDocument();
  });

  it("uploads nothing when the member cancels", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const mutations = await open();
    drop([jpeg("a.jpg")]);
    await screen.findByText("Upload this photo?");
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/Adding/)).toBeNull();
    expect(mutations).toEqual([]);
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("takes several files from the picker, up to the day's limit", async () => {
    await open(2);
    const input = screen.getByLabelText("Photos to add");
    expect(input).toHaveAttribute("multiple");
    fireEvent.change(input, {
      target: { files: [jpeg("a.jpg"), jpeg("b.jpg"), jpeg("c.jpg")] },
    });
    expect(await screen.findByText("Adding 2 photos…")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "“c.jpg” is more than the unit can add today",
    );
    expect(screen.getByText("Add photos")).toBeDisabled();
  });
});
