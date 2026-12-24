import { useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link, Navigate } from "react-router";

import Dialog from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import DeleteButton from "../tasks/DeleteButton";
import type { RoleDialog_footer$key } from "./__generated__/RoleDialog_footer.graphql";
import type { RoleDialogDeleteMutation } from "./__generated__/RoleDialogDeleteMutation.graphql";
import type { RoleDialogQuery } from "./__generated__/RoleDialogQuery.graphql";
import RoleEditor from "./RoleEditor";
import { unlistRole } from "./store";

interface Props {
  unitId: string;
  /** Only who is in it, not the rest of it. */
  peopleOnly: boolean;
  /** It was saved or deleted; what to say about that. */
  onDone: (message: string) => void;
}

/** An on-call role to change, or a new one when there is no `roleId`. */
export default function RoleDialog({
  roleId,
  onClose,
  ...props
}: Props & { roleId: string | null; onClose: () => void }) {
  const title = !roleId
    ? "New role"
    : props.peopleOnly
      ? "Who is on call"
      : "Edit role";
  return (
    <Dialog title={title} onClose={onClose}>
      {roleId ? (
        <Existing roleId={roleId} {...props} />
      ) : (
        <RoleEditor role={null} {...props} peopleOnly={false} />
      )}
    </Dialog>
  );
}

function Existing({ roleId, ...props }: Props & { roleId: string }) {
  const [reads, setReads] = useState(0);
  const { onCallRole: role } = useRetryableLazyLoadQuery<RoleDialogQuery>(
    graphql`
      query RoleDialogQuery($id: ID!) {
        onCallRole(id: $id) {
          locationId
          ...RoleEditor_role
          ...RoleDialog_footer
        }
      }
    `,
    { id: roleId },
    { fetchPolicy: "network-only", fetchKey: reads },
  );
  if (!role) return <p className="m-0">This role has been deleted.</p>;
  // A link to it from somewhere else.
  if (role.locationId !== props.unitId)
    return (
      <Navigate
        to={`/app/u/${role.locationId}/oncall?${props.peopleOnly ? "people" : "role"}=${roleId}`}
        replace
      />
    );
  return (
    <>
      <RoleEditor
        key={reads}
        role={role}
        onReload={() => setReads((n) => n + 1)}
        {...props}
      />
      {!props.peopleOnly && (
        <Footer role={role} unitId={props.unitId} onDone={props.onDone} />
      )}
    </>
  );
}

function Footer({
  role: roleKey,
  unitId,
  onDone,
}: {
  role: RoleDialog_footer$key;
  unitId: string;
  onDone: (message: string) => void;
}) {
  const role = useFragment(
    graphql`
      fragment RoleDialog_footer on OnCallRole {
        id
        name
        updatedBy
      }
    `,
    roleKey,
  );
  const environment = useRelayEnvironment();
  const [problem, setProblem] = useState<string | null>(null);

  const remove = async () => {
    setProblem(null);
    try {
      await mutate<RoleDialogDeleteMutation>(
        environment,
        graphql`
          mutation RoleDialogDeleteMutation($id: ID!) {
            deleteOnCallRole(id: $id)
          }
        `,
        { id: role.id },
        { updater: (store) => unlistRole(store, unitId, role.id) },
      );
      onDone("Role deleted.");
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const history = new URLSearchParams({
    entity: role.id,
    label: role.name,
    etype: "on_call_role",
  });
  return (
    <footer className="mt-6 border-t border-line-faint pt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
        {role.updatedBy && <span>Last changed by {role.updatedBy}</span>}
        <Link
          to={`/app/u/${unitId}/audit?${history}`}
          className="text-navy underline"
        >
          History
        </Link>
        <div className="ml-auto text-base">
          <DeleteButton
            name={role.name}
            question="It goes for everyone at the unit."
            onDelete={remove}
          />
        </div>
      </div>
      {problem && (
        <p role="alert" className="mb-0 text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
    </footer>
  );
}
