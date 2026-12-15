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
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { MeetingFormTestQuery } from "./__generated__/MeetingFormTestQuery.graphql";
import { MeetingContext, type MeetingTools } from "./MeetingContext";
import MeetingForm from "./MeetingForm";
import { MeetingSession } from "./session";
import { fromInput } from "./time";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
});

const at = (time: string) => fromInput(`2026-12-01T${time}`)!;

async function open(times: { startedAt?: number; finishedAt?: number }) {
  const sent: Variables[] = [];
  const meeting = {
    __typename: "Meeting",
    id: "m",
    title: "Unit meeting",
    description: "",
    startsAt: at("19:00"),
    startedAt: null,
    finishedAt: null,
    version: 4,
    ...times,
  };
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.operationKind !== "mutation")
        return Promise.resolve({ data: { meeting } });
      sent.push(variables);
      return Promise.resolve({ data: { updateMeeting: meeting } });
    }),
    store: new Store(new RecordSource()),
  });
  const session = new MeetingSession(environment, "m", "u");
  const onClose = vi.fn();
  function Form() {
    const { meeting } = useLazyLoadQuery<MeetingFormTestQuery>(
      graphql`
        query MeetingFormTestQuery {
          meeting(id: "m") {
            ...MeetingForm_meeting
          }
        }
      `,
      {},
    );
    return (
      meeting && (
        <MeetingForm meeting={meeting} anchor="--a" onClose={onClose} />
      )
    );
  }
  await act(async () => {
    render(
      <RelayEnvironmentProvider environment={environment}>
        <MeetingContext value={{ session } as MeetingTools}>
          <Suspense>
            <Form />
          </Suspense>
        </MeetingContext>
      </RelayEnvironmentProvider>,
    );
  });
  const type = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  const save = () => act(async () => screen.getByText("Save").click());
  return { sent, onClose, type, save };
}

describe("MeetingForm", () => {
  it("offers the times a meeting has", async () => {
    await open({});
    expect(screen.getByLabelText("Starts")).toHaveValue("2026-12-01T19:00");
    expect(screen.queryByLabelText("Started")).toBeNull();
    expect(screen.queryByLabelText("Finished")).toBeNull();
  });

  it("sends only what was changed", async () => {
    const { sent, onClose, type, save } = await open({
      startedAt: at("19:05") + 20,
      finishedAt: at("21:00"),
    });
    type("Finished", "2026-12-01T20:30");
    // Put back as it was, less the seconds the input doesn't show.
    type("Started", "2026-12-01T19:06");
    type("Started", "2026-12-01T19:05");
    await save();
    expect(sent).toEqual([
      {
        id: "m",
        expectedVersion: 4,
        finishedAt: at("20:30"),
        // Relay's way of leaving an argument out; the API changes nothing for null.
        title: null,
        description: null,
        startsAt: null,
        startedAt: null,
      },
    ]);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("asks for a time that has been cleared", async () => {
    const { sent, type, save } = await open({});
    type("Starts", "");
    await save();
    expect(sent).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("Starts needs a date");
  });
});
