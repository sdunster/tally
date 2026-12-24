import { graphql } from "react-relay";

import { useViewer } from "../../auth/useViewer";
import Dialog from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { statusLabel } from "../meetings/equipmentStatus";
import { outlineButton } from "../meetings/styles";
import TaskEditor from "../tasks/TaskEditor";
import type { FixTaskDialogQuery } from "./__generated__/FixTaskDialogQuery.graphql";
import { fixTask, suggestList, type Fault } from "./fixTask";

interface Props {
  item: { readonly name: string; readonly type: string };
  fault: Fault;
  unitId: string;
  /** The task was added; what to say about that. */
  onDone: (message: string) => void;
  onClose: () => void;
}

/** Once something needs fixing, offers a task for it, filled in from what happened. */
export default function FixTaskDialog(props: Props) {
  return (
    <Dialog title="Add a task?" onClose={props.onClose}>
      <Offer {...props} />
    </Dialog>
  );
}

function Offer({ item, fault, unitId, onDone, onClose }: Props) {
  const { locations } = useViewer();
  const instanceId = locations.find((l) => l.id === unitId)?.instanceId ?? "";
  const { tallyLocation, tallyViewer } =
    useRetryableLazyLoadQuery<FixTaskDialogQuery>(
      graphql`
        query FixTaskDialogQuery($unitId: ID!, $instanceId: ID!) {
          tallyViewer(instanceId: $instanceId) {
            member {
              id
              name
            }
          }
          tallyLocation(id: $unitId) {
            taskLists {
              id
              name
            }
          }
        }
      `,
      { unitId, instanceId },
      { fetchPolicy: "store-or-network" },
    );
  const lists = tallyLocation.taskLists.toSorted((a, b) =>
    a.name.localeCompare(b.name),
  );
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-brand/10 px-4 py-3">
        <p className="m-0 min-w-0 flex-1 basis-60">
          {item.name}’s status is now{" "}
          <strong>{statusLabel(fault.status)}</strong>. Add a task so that
          someone gets it fixed?
        </p>
        <button type="button" className={outlineButton} onClick={onClose}>
          No task
        </button>
      </div>
      <TaskEditor
        task={null}
        draft={fixTask(item, fault)}
        unitId={unitId}
        lists={lists}
        listId={suggestList(lists, item.type)?.id ?? null}
        me={
          tallyViewer.member ? { kind: "MEMBER", ...tallyViewer.member } : null
        }
        onDone={onDone}
      />
    </>
  );
}
