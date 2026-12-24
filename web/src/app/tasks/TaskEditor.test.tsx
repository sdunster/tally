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

import type { TaskEditorTestQuery } from "./__generated__/TaskEditorTestQuery.graphql";
import TaskEditor from "./TaskEditor";

const TASK = {
  __typename: "Task",
  id: "t",
  version: 4,
  title: "Check tyres",
  description: "And the spare",
  dueDate: "2026-12-30",
  list: { __typename: "TaskList", id: "shed" },
  recurrence: { every: 2, unit: "WEEKS" },
  assigneeIds: ["gone"],
  assigneeParties: [],
  photoAssetIds: [],
  photos: [],
  noteIds: ["deleted", "n"],
  notes: [{ __typename: "Note", id: "n", title: "Pressures" }],
  documentIds: [],
  documents: [],
};

async function open() {
  const sent: Variables[] = [];
  let version = TASK.version;
  const environment = new Environment({
    network: Network.create((request, variables) => {
      if (request.operationKind !== "mutation")
        return Promise.resolve({ data: { task: { ...TASK, version } } });
      sent.push(variables);
      return Promise.resolve({ data: { updateTask: null } });
    }),
    store: new Store(new RecordSource()),
  });
  const onDone = vi.fn();
  const query = graphql`
    query TaskEditorTestQuery {
      task(id: "t") {
        ...TaskEditor_task
      }
    }
  `;
  let again = () => {};
  function Form({ reads }: { reads: number }) {
    const { task } = useLazyLoadQuery<TaskEditorTestQuery>(
      query,
      {},
      { fetchKey: reads, fetchPolicy: "store-and-network" },
    );
    return (
      task && (
        <TaskEditor
          task={task}
          unitId="u"
          lists={[{ id: "shed", name: "Shed" }]}
          listId={null}
          me={{ kind: "MEMBER", id: "me", name: "Alex Kim" }}
          onDone={onDone}
        />
      )
    );
  }
  const page = (reads: number) => (
    <RelayEnvironmentProvider environment={environment}>
      <Suspense>
        <Form reads={reads} />
      </Suspense>
    </RelayEnvironmentProvider>
  );
  await act(async () => {
    const { rerender } = render(page(0));
    again = () => rerender(page(1));
  });
  return {
    sent,
    onDone,
    save: () => act(async () => screen.getByText("Save").click()),
    /** Someone else changes it, and the page behind the form reads that. */
    changeElsewhere: async () => {
      version++;
      await act(async () => again());
    },
  };
}

describe("TaskEditor", () => {
  it("sends every field null would clear, and leaves out unchanged links", async () => {
    const { sent, onDone, save } = await open();
    fireEvent.change(screen.getByLabelText("Task"), {
      target: { value: " Check the tyres " },
    });
    await save();
    expect(sent).toEqual([
      {
        id: "t",
        expectedVersion: 4,
        title: "Check the tyres",
        description: "And the spare",
        listId: "shed",
        dueDate: "2026-12-30",
        recurrence: { every: 2, unit: "WEEKS" },
        // Relay's way of leaving an argument out; the API changes nothing for null.
        assigneeParties: null,
        photoAssetIds: null,
        noteIds: null,
        documentIds: null,
      },
    ]);
    expect(onDone).toHaveBeenCalledWith("Task saved.");
  });

  it("keeps a link to a deleted note when unlinking another", async () => {
    const { sent, save } = await open();
    fireEvent.click(screen.getByLabelText("Unlink Pressures"));
    await save();
    expect(sent[0].noteIds).toEqual(["deleted"]);
  });

  it("assigns it to you", async () => {
    const { sent, save } = await open();
    fireEvent.click(screen.getByText("Assign to me"));
    await save();
    expect(sent[0].assigneeParties).toEqual([{ personId: "me" }]);
  });

  it("saves over the version it was filled in from, not a later one", async () => {
    const { sent, save, changeElsewhere } = await open();
    await changeElsewhere();
    await save();
    expect(sent[0].expectedVersion).toBe(4);
  });
});
