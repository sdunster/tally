import { useState } from "react";
import { graphql, useFragment } from "react-relay";

import { Popover } from "../../components/ui/Dialog";
import { cn } from "../../lib/tw";
import type { RoleRow_role$key } from "./__generated__/RoleRow_role.graphql";
import type { RoleRowSwapMutation } from "./__generated__/RoleRowSwapMutation.graphql";
import LinkedRow from "./LinkedRow";
import { useMeeting } from "./MeetingContext";
import {
  partyInput,
  partyKey,
  partyNames,
  toggleParty,
  type Party,
} from "./parties";
import PartyPicker from "./PartyPicker";
import { outlineButton, primaryButton } from "./styles";

/** An on-call role on a topic: who holds it, and swapping them. */
export default function RoleRow({
  role: roleKey,
  topicId,
}: {
  role: RoleRow_role$key;
  topicId: string;
}) {
  const role = useFragment(
    // The parties' fields are read by the functions in parties.ts.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment RoleRow_role on OnCallRole {
        id
        name
        version
        primaryParty {
          kind
          id
          name
        }
        secondaryParties {
          kind
          id
          name
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    roleKey,
  );
  const { session, run } = useMeeting();
  const [swapping, setSwapping] = useState(false);

  const save = (primary: Party | null, secondaries: readonly Party[]) =>
    run(() =>
      session.mutate<RoleRowSwapMutation>(
        graphql`
          mutation RoleRowSwapMutation(
            $id: ID!
            $expectedVersion: Int!
            $primaryParty: PartyInput
            $secondaryParties: [PartyInput!]
          ) {
            updateOnCallRole(
              id: $id
              expectedVersion: $expectedVersion
              primaryParty: $primaryParty
              secondaryParties: $secondaryParties
            ) {
              ...RoleRow_role
            }
          }
        `,
        {
          id: role.id,
          expectedVersion: role.version,
          primaryParty: primary ? partyInput(primary) : null,
          secondaryParties: secondaries.map(partyInput),
        },
      ),
    );

  return (
    <LinkedRow
      kind="On call"
      field="onCallRoleIds"
      id={role.id}
      topicId={topicId}
    >
      <span>{role.name}</span>
      <strong>{role.primaryParty?.name ?? "Nobody"}</strong>
      {role.secondaryParties.length > 0 && (
        <span className="text-base text-ink-muted">
          with {partyNames(role.secondaryParties)}
        </span>
      )}
      <button
        type="button"
        onClick={() => setSwapping(true)}
        className={`${outlineButton} py-0.5 text-base`}
      >
        {role.primaryParty ? "Swap" : "Choose"}
      </button>
      {swapping && (
        <SwapDialog
          name={role.name}
          primary={role.primaryParty ?? null}
          secondaries={role.secondaryParties}
          onSave={save}
          onClose={() => setSwapping(false)}
        />
      )}
    </LinkedRow>
  );
}

function SwapDialog({
  name,
  primary: initialPrimary,
  secondaries: initialSecondaries,
  onSave,
  onClose,
}: {
  name: string;
  primary: Party | null;
  secondaries: readonly Party[];
  onSave: (
    primary: Party | null,
    secondaries: readonly Party[],
  ) => Promise<boolean>;
  onClose: () => void;
}) {
  const [primary, setPrimary] = useState(initialPrimary);
  const [secondaries, setSecondaries] = useState(initialSecondaries);
  const [part, setPart] = useState<"primary" | "secondary">("primary");
  const [busy, setBusy] = useState(false);

  const pick = (party: Party) => {
    if (part === "primary") {
      setPrimary(party);
      setSecondaries((list) =>
        list.filter((p) => partyKey(p) !== partyKey(party)),
      );
    } else if (!primary || partyKey(primary) !== partyKey(party)) {
      setSecondaries((list) => toggleParty(list, party));
    }
  };

  const tab = (value: typeof part, heading: string, who: string) => (
    <button
      type="button"
      aria-pressed={part === value}
      onClick={() => setPart(value)}
      className={cn(
        "min-w-0 flex-1 cursor-pointer rounded-xl border-2 border-line px-4 py-2 text-left",
        part === value && "border-navy",
      )}
    >
      <span className="block text-sm text-ink-muted">{heading}</span>
      <span className="block truncate text-lg font-semibold">{who}</span>
    </button>
  );

  return (
    <Popover keeps title={name} onClose={onClose}>
      <div className="mb-4 flex gap-3">
        {tab("primary", "On call", primary?.name ?? "Nobody")}
        {tab("secondary", "Also on call", partyNames(secondaries) || "Nobody")}
      </div>
      <PartyPicker
        selected={part === "primary" ? (primary ? [primary] : []) : secondaries}
        onPick={pick}
      />
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          disabled={busy || !primary}
          className={primaryButton}
          onClick={async () => {
            setBusy(true);
            if (await onSave(primary, secondaries)) onClose();
            else setBusy(false);
          }}
        >
          Save
        </button>
      </div>
    </Popover>
  );
}
