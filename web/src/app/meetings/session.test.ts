import { addLinks, LINK_FIELDS } from "@tally/core/meetings";
import { Environment, Network, RecordSource, Store } from "relay-runtime";
import { describe, expect, it, vi } from "vitest";

import { MutationFieldError } from "../../lib/relayErrors";
import { moved } from "./order";
import { MeetingSession, TextConflictError } from "./session";

/** An API holding one topic, which refuses a change made against an old version. */
function setUp() {
  const topic = {
    __typename: "AgendaItem",
    id: "t1",
    version: 1,
    text: "Roster",
    taskIds: ["a"] as string[],
  };
  const answer = () => ({
    ...topic,
    equipmentIds: [],
    onCallRoleIds: [],
    calendarEventIds: [],
    reservationIds: [],
    photoAssetIds: [],
    noteIds: [],
    documentIds: [],
    presenterParty: null,
    tasks: [],
    equipment: [],
    onCallRoles: [],
    calendarEvents: [],
    reservations: [],
    photos: [],
    notes: [],
    documents: [],
  });
  const updates: Record<string, unknown>[] = [];
  const fetch = vi.fn(
    async (request: { name: string }, variables: Record<string, unknown>) => {
      if (request.name === "sessionTopicQuery")
        return { data: { agendaItem: answer() } };
      updates.push(variables);
      if (variables.expectedVersion !== topic.version) {
        throw new MutationFieldError([
          { message: "Changed", extensions: { code: "CONFLICT" } } as never,
        ]);
      }
      const { text, taskIds } = variables;
      if (text != null) topic.text = text as string;
      if (taskIds != null) topic.taskIds = taskIds as string[];
      topic.version++;
      return { data: { updateAgendaItem: answer() } };
    },
  );
  const environment = new Environment({
    network: Network.create(fetch as never),
    store: new Store(new RecordSource({ t1: { __id: "t1", ...topic } })),
  });
  return {
    session: new MeetingSession(environment, "m1", "u1"),
    topic,
    updates,
  };
}

describe("MeetingSession", () => {
  it("sends one change at a time, each against the version the last left", async () => {
    const { session, topic, updates } = setUp();
    await Promise.all([
      session.saveText("t1", "Roster", "Roster\n\n- Done"),
      session.link("t1", "taskIds", ["b"]),
    ]);
    expect(updates.map((u) => u.expectedVersion)).toEqual([1, 2]);
    expect(topic).toMatchObject({
      text: "Roster\n\n- Done",
      taskIds: ["a", "b"],
    });
  });

  it("adds to what someone else linked meanwhile", async () => {
    const { session, topic } = setUp();
    Object.assign(topic, { version: 5, taskIds: ["a", "theirs"] });
    await session.link("t1", "taskIds", ["b"]);
    expect(topic.taskIds).toEqual(["a", "theirs", "b"]);
  });

  it("saves over a change that left the text alone, but not over new text", async () => {
    const { session, topic } = setUp();
    topic.version = 5;
    await session.saveText("t1", "Roster", "Mine");
    expect(topic.text).toBe("Mine");

    Object.assign(topic, { version: 9, text: "Theirs" });
    await expect(session.saveText("t1", "Mine", "Mine 2")).rejects.toThrow(
      TextConflictError,
    );
    expect(topic.text).toBe("Theirs");
  });

  it("counts notes and documents against one limit", async () => {
    const { session } = setUp();
    const ids = Array.from({ length: 9 }, (_, i) => `n${i}`);
    await expect(
      session.updateTopic("t1", (topic) =>
        addLinks(topic, { noteIds: ids, documentIds: ["d1", "d2"] }),
      ),
    ).rejects.toThrow("at most 10 notes and documents");
  });

  it("goes on after a change that failed", async () => {
    const { session, topic } = setUp();
    const tooMany = Array.from({ length: 10 }, (_, i) => `n${i}`);
    await expect(session.link("t1", "taskIds", tooMany)).rejects.toThrow(
      /at most 10/,
    );
    await session.unlink("t1", "taskIds", "a");
    expect(topic.taskIds).toEqual([]);
  });
});

/** An API holding a meeting's topics in order, whose agenda others can add to. */
function setUpMeeting() {
  const order = ["a", "b"];
  const topic = (id: string) => ({
    __typename: "AgendaItem",
    id,
    version: 1,
    text: id,
    ...Object.fromEntries(LINK_FIELDS.map((f) => [f, []])),
    presenterParty: null,
    tasks: [],
    equipment: [],
    onCallRoles: [],
    calendarEvents: [],
    reservations: [],
    photos: [],
    notes: [],
    documents: [],
  });
  const fetch = async (
    request: { name: string },
    variables: Record<string, unknown>,
  ) => {
    switch (request.name) {
      case "sessionMeetingQuery":
        return {
          data: {
            meeting: {
              __typename: "Meeting",
              id: "m1",
              title: "",
              startsAt: 0,
              startedAt: null,
              finishedAt: null,
              status: "PLANNED",
              version: 1,
              items: order.map(topic),
            },
          },
        };
      case "sessionCreateTopicMutation":
        order.push("new");
        return { data: { createAgendaItem: topic("new") } };
      case "sessionReorderMutation": {
        const ids = variables.itemIds as string[];
        if ([...ids].sort().join() !== [...order].sort().join())
          throw new MutationFieldError([
            { message: "Not its topics" } as never,
          ]);
        order.splice(0, order.length, ...ids);
        return { data: { reorderAgendaItems: order.map(topic) } };
      }
    }
    throw new Error(`Unexpected ${request.name}`);
  };
  const environment = new Environment({
    network: Network.create(fetch as never),
    store: new Store(new RecordSource()),
  });
  return { session: new MeetingSession(environment, "m1", "u1"), order };
}

describe("the order of topics", () => {
  it("has one added after another there in the API too", async () => {
    const { session, order } = setUpMeeting();
    await session.reload();
    await session.addTopic("New", {}, { after: "a" });
    expect(order).toEqual(["a", "new", "b"]);
    expect(session.topicIds()).toEqual(["a", "new", "b"]);
  });

  it("is worked out again as often as someone else adds one, up to three tries", async () => {
    const { session, order } = setUpMeeting();
    await session.reload();
    const reload = session.reload.bind(session);
    let late = 2;
    session.reload = async () => {
      await reload();
      if (--late > 0) order.push("late");
    };
    order.push("theirs");
    await session.arrange((ids) => moved(ids, 0, 1));
    expect(order).toEqual(["b", "a", "theirs", "late"]);
  });

  it("is worked out again when someone else has added a topic", async () => {
    const { session, order } = setUpMeeting();
    await session.reload();
    order.push("theirs");
    await session.arrange((ids) => moved(ids, 0, 1));
    expect(order).toEqual(["b", "a", "theirs"]);
  });
});
