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

import { fromInput } from "../meetings/time";
import type { EventEditorTestQuery } from "./__generated__/EventEditorTestQuery.graphql";
import EventEditor from "./EventEditor";

const at = (time: string) => fromInput(time)!;
const EVENT = {
  __typename: "CalendarEvent",
  id: "e",
  version: 3,
  title: "Training",
  description: "",
  allDay: false,
  startTime: at("2026-12-01T19:00"),
  endTime: at("2026-12-02T00:00"),
  startDate: null,
  endDate: null,
  repeat: "WEEKLY",
  repeatUntil: null,
  calendarId: "c",
  noteIds: ["deleted"],
  notes: [],
  documentIds: [],
  documents: [],
};

async function open(adding = false) {
  const sent: Variables[] = [];
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.operationKind !== "mutation")
        return Promise.resolve({ data: { calendarEvent: EVENT } });
      sent.push(variables);
      return Promise.resolve({
        data: { updateCalendarEvent: EVENT, createCalendarEvent: EVENT },
      });
    }),
    store: new Store(new RecordSource()),
  });
  const onSaved = vi.fn();
  function Form() {
    const { calendarEvent } = useLazyLoadQuery<EventEditorTestQuery>(
      graphql`
        query EventEditorTestQuery {
          calendarEvent(id: "e") {
            ...EventEditor_event
          }
        }
      `,
      {},
    );
    return (
      <EventEditor
        event={adding ? null : calendarEvent!}
        unitId="u"
        day="2030-06-05"
        calendars={[{ id: "c", name: "Training", color: "RED" }]}
        calendarId="c"
        onSaved={onSaved}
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
  const type = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  return { sent, onSaved, press, type };
}

describe("EventEditor", () => {
  it("moves an event's end with its start", async () => {
    const { sent, onSaved, press, type } = await open();
    type("Starts", "2026-12-03T18:00");
    await press("Save");
    expect(sent).toEqual([
      expect.objectContaining({
        id: "e",
        expectedVersion: 3,
        startTime: at("2026-12-03T18:00"),
        endTime: at("2026-12-03T23:00"),
        repeat: "WEEKLY",
        repeatUntil: null,
        calendarId: "c",
        // Not changed, so a link to a deleted note stays.
        noteIds: null,
      }),
    ]);
    expect(onSaved).toHaveBeenCalledWith("Event saved.");
  });

  it("makes one ending at midnight all day on just the day it was", async () => {
    const { sent, press } = await open();
    fireEvent.click(screen.getByLabelText("All day"));
    await press("Save");
    expect(sent[0]).toMatchObject({
      allDay: true,
      startDate: "2026-12-01",
      endDate: "2026-12-01",
      startTime: null,
      endTime: null,
    });
  });

  it("adds one on the day picked, repeating until a day", async () => {
    const { sent, onSaved, press, type } = await open(true);
    await press("Add event");
    expect(screen.getByRole("alert")).toHaveTextContent("title");
    type("Title", " Open day ");
    type("Repeats", "DAILY");
    fireEvent.click(screen.getByLabelText("Stops repeating"));
    await press("Add event");
    expect(sent).toEqual([
      expect.objectContaining({
        unitId: "u",
        title: "Open day",
        startTime: at("2030-06-05T09:00"),
        endTime: at("2030-06-05T10:00"),
        repeat: "DAILY",
        repeatUntil: "2030-06-11",
        calendarId: "c",
      }),
    ]);
    expect(onSaved).toHaveBeenCalledWith("Event added.", "2030-06-05");
  });

  it("never sends when to stop for one that doesn't repeat", async () => {
    const { sent, press, type } = await open();
    fireEvent.click(screen.getByLabelText("Stops repeating"));
    type("Repeats", "");
    await press("Save");
    expect(sent[0]).toMatchObject({ repeat: null, repeatUntil: null });
  });
});
