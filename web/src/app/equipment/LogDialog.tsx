import { useState, type FormEvent } from "react";
import { graphql, useRelayEnvironment } from "react-relay";

import { useViewer } from "../../auth/useViewer";
import Dialog from "../../components/ui/Dialog";
import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import Problem from "../documents/Problem";
import { statusLabel, type Status } from "../meetings/equipmentStatus";
import { field, label, primaryButton } from "../meetings/styles";
import { nowSeconds } from "../meetings/time";
import SopBanner from "../photos/SopBanner";
import type { LogDialogCheckMutation } from "./__generated__/LogDialogCheckMutation.graphql";
import type { LogDialogStatusMutation } from "./__generated__/LogDialogStatusMutation.graphql";
import type { SopNote } from "./EquipmentPage";
import type { Fault } from "./fixTask";
import { markChanged } from "./listing";
import StatusChoice from "./StatusChoice";

/**
 * Add to the log: a new status, which needs a comment saying why, or that you have checked
 * it, which leaves the status as it is.
 */
export default function LogDialog({
  mode,
  id,
  name,
  status: current,
  borrowing,
  onSaved,
  onClose,
}: {
  mode: "status" | "check";
  id: string;
  name: string;
  status: string;
  /** The unit's note about lending equipment. */
  borrowing: SopNote | undefined;
  onSaved: (entry: Fault) => void;
  onClose: () => void;
}) {
  const environment = useRelayEnvironment();
  const viewer = useViewer();
  const [status, setStatus] = useState<Status | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const changing = mode === "status";

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const why = comment.trim();
    if (changing && !status) return setProblem("Choose its new status.");
    if (changing && !why) return setProblem("Say why its status is changing.");
    setBusy(true);
    setProblem(null);
    try {
      if (status)
        await mutate<LogDialogStatusMutation>(
          environment,
          graphql`
            mutation LogDialogStatusMutation(
              $id: ID!
              $status: EquipmentStatus!
              $comment: String!
            ) {
              changeEquipmentStatus(
                id: $id
                status: $status
                comment: $comment
              ) {
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...EquipmentPage_equipment
              }
            }
          `,
          { id, status, comment: why },
          { updater: markChanged },
        );
      else
        await mutate<LogDialogCheckMutation>(
          environment,
          graphql`
            mutation LogDialogCheckMutation($id: ID!, $comment: String) {
              checkEquipment(id: $id, comment: $comment) {
                # eslint-disable-next-line relay/must-colocate-fragment-spreads
                ...EquipmentPage_equipment
              }
            }
          `,
          { id, comment: why || null },
          { updater: markChanged },
        );
      onSaved({
        status: status ?? current,
        comment: why,
        by: viewer.name,
        at: nowSeconds(),
      });
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={changing ? "Change status" : "Log a check"}
      onClose={onClose}
    >
      <form onSubmit={save} className="flex flex-col gap-5">
        <p className="m-0">
          {name}’s status is <strong>{statusLabel(current)}</strong>.
          {!changing && " Logging a check doesn’t change that."}
        </p>
        {changing && (
          <StatusChoice
            legend="New status"
            value={status}
            except={current}
            onChange={(s) => {
              setStatus(s);
              setProblem(null);
            }}
          />
        )}
        {status === "BORROWED" && borrowing && <SopBanner {...borrowing} />}
        <label className={label}>
          {changing ? "Why? (kept in its log)" : "Comment (optional)"}
          <textarea
            rows={3}
            className={field}
            placeholder={
              changing
                ? "e.g. Flat rear tyre, booked in for Tuesday"
                : "e.g. Fuel full, lights OK"
            }
            value={comment}
            maxLength={1000}
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
        <Problem text={problem} />
        <button
          type="submit"
          disabled={busy}
          className={`${primaryButton} self-end`}
        >
          {busy ? "Saving…" : changing ? "Change status" : "Log check"}
        </button>
      </form>
    </Dialog>
  );
}
