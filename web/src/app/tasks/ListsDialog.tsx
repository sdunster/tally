import { graphql, useRelayEnvironment } from "react-relay";

import { mutate } from "../../lib/mutate";
import NamesDialog, { type Named } from "../NamesDialog";
import type { ListsDialogCreateMutation } from "./__generated__/ListsDialogCreateMutation.graphql";
import type { ListsDialogDeleteMutation } from "./__generated__/ListsDialogDeleteMutation.graphql";
import type { ListsDialogRenameMutation } from "./__generated__/ListsDialogRenameMutation.graphql";
import { addTaskList, removeTaskList } from "./listing";

export type List = Named;

/** Add, rename and delete the unit's task lists. */
export default function ListsDialog({
  unitId,
  lists,
  onChanged,
  onClose,
}: {
  unitId: string;
  lists: readonly List[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const environment = useRelayEnvironment();

  const add = (name: string) =>
    mutate<ListsDialogCreateMutation>(
      environment,
      graphql`
        mutation ListsDialogCreateMutation($unitId: ID!, $name: String!) {
          createTaskList(locationId: $unitId, name: $name) {
            # Read by the page, once it is in the unit's lists.
            # eslint-disable-next-line relay/unused-fields
            id
            # eslint-disable-next-line relay/unused-fields
            name
          }
        }
      `,
      { unitId, name },
      {
        updater: (store) =>
          addTaskList(store, unitId, store.getRootField("createTaskList")),
      },
    );

  const rename = (id: string, name: string) =>
    mutate<ListsDialogRenameMutation>(
      environment,
      graphql`
        mutation ListsDialogRenameMutation($id: ID!, $name: String!) {
          renameTaskList(id: $id, name: $name) {
            # As above.
            # eslint-disable-next-line relay/unused-fields
            name
          }
        }
      `,
      { id, name },
    );

  const remove = (id: string) =>
    mutate<ListsDialogDeleteMutation>(
      environment,
      graphql`
        mutation ListsDialogDeleteMutation($id: ID!) {
          deleteTaskList(id: $id)
        }
      `,
      { id },
      { updater: (store) => removeTaskList(store, unitId, id) },
    );

  return (
    <NamesDialog
      title="Task lists"
      noun="list"
      hint="Lists group the unit’s tasks, for example by vehicle or area. Every task also shows under All tasks."
      placeholder="New list, e.g. Vehicles"
      question="Its tasks stay, under All tasks."
      items={lists}
      onAdd={add}
      onRename={rename}
      onDelete={remove}
      onChanged={onChanged}
      onClose={onClose}
    />
  );
}
