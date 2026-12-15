import { useState, type FormEvent } from "react";
import { graphql, useFragment } from "react-relay";

import { Popover } from "../../components/ui/Dialog";
import type { EquipmentRow_equipment$key } from "./__generated__/EquipmentRow_equipment.graphql";
import type { EquipmentRowStatusMutation } from "./__generated__/EquipmentRowStatusMutation.graphql";
import { STATUSES, type Status } from "./equipmentStatus";
import LinkedRow from "./LinkedRow";
import { useMeeting } from "./MeetingContext";
import StatusPill from "./StatusPill";
import { field, label, primaryButton } from "./styles";

/** A piece of equipment on a topic, and changing its status. */
export default function EquipmentRow({
  equipment: equipmentKey,
  topicId,
}: {
  equipment: EquipmentRow_equipment$key;
  topicId: string;
}) {
  const equipment = useFragment(
    graphql`
      fragment EquipmentRow_equipment on Equipment {
        id
        name
        status
      }
    `,
    equipmentKey,
  );
  const [changing, setChanging] = useState(false);
  return (
    <LinkedRow
      kind="Equipment"
      field="equipmentIds"
      id={equipment.id}
      topicId={topicId}
    >
      <span>{equipment.name}</span>
      <button
        type="button"
        title="Change status"
        onClick={() => setChanging(true)}
        className="cursor-pointer rounded-full hover:bg-surface-raised"
      >
        <StatusPill status={equipment.status} />
      </button>
      {changing && (
        <StatusDialog
          id={equipment.id}
          name={equipment.name}
          status={equipment.status}
          onClose={() => setChanging(false)}
        />
      )}
    </LinkedRow>
  );
}

function StatusDialog({
  id,
  name,
  status: current,
  onClose,
}: {
  id: string;
  name: string;
  status: string;
  onClose: () => void;
}) {
  const { session, run } = useMeeting();
  const [status, setStatus] = useState<string>(current);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = status !== current && comment.trim() !== "";

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    const worked = await run(() =>
      session.mutate<EquipmentRowStatusMutation>(
        graphql`
          mutation EquipmentRowStatusMutation(
            $id: ID!
            $status: EquipmentStatus!
            $comment: String!
          ) {
            changeEquipmentStatus(id: $id, status: $status, comment: $comment) {
              ...EquipmentRow_equipment
            }
          }
        `,
        { id, status: status as Status, comment: comment.trim() },
      ),
    );
    if (worked) onClose();
    else setBusy(false);
  };

  return (
    <Popover keeps title={name} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="sr-only">Status</legend>
          {STATUSES.map((s) => (
            <label
              key={s.value}
              className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-lg hover:bg-surface-raised"
            >
              <input
                type="radio"
                name="status"
                checked={status === s.value}
                onChange={() => setStatus(s.value)}
              />
              <StatusPill status={s.value} />
              {s.value === current && (
                <span className="text-sm text-ink-muted">Now</span>
              )}
            </label>
          ))}
        </fieldset>
        <label className={label}>
          Why (kept in its log)
          <input
            className={field}
            value={comment}
            maxLength={1000}
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={!ready || busy}
          className={`${primaryButton} self-end`}
        >
          Save
        </button>
      </form>
    </Popover>
  );
}
