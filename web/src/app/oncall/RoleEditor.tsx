import { useState, type FormEvent, type ReactNode } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";

import { mutate } from "../../lib/mutate";
import { errorText, isConflict } from "../../lib/relayErrors";
import { partyInput } from "../meetings/parties";
import { field, label, outlineButton, primaryButton } from "../meetings/styles";
import { changedIds, linkItems, type LinkItem } from "../tasks/attachments";
import TaskLinks from "../tasks/TaskLinks";
import type { RoleEditor_role$key } from "./__generated__/RoleEditor_role.graphql";
import type { RoleEditorCreateMutation } from "./__generated__/RoleEditorCreateMutation.graphql";
import type { RoleEditorDetailsMutation } from "./__generated__/RoleEditorDetailsMutation.graphql";
import type { RoleEditorUpdateMutation } from "./__generated__/RoleEditorUpdateMutation.graphql";
import { samePeople, type People } from "./people";
import RolePeople from "./RolePeople";
import { listRole } from "./store";

const NOBODY: People = { primary: null, secondaries: [] };

/** The form for a new role (no `role`), or to change one, or only who is in it. */
export default function RoleEditor({
  role: roleKey,
  unitId,
  peopleOnly,
  onDone,
  onReload,
}: {
  role: RoleEditor_role$key | null;
  unitId: string;
  peopleOnly: boolean;
  onDone: (message: string) => void;
  /** Read the role again and start over from that. */
  onReload?: () => void;
}) {
  const latest = useFragment(
    // Some are read by linkItems and partyInput.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment RoleEditor_role on OnCallRole {
        id
        version
        name
        description
        phone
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
        noteIds
        notes {
          id
          title
        }
        documentIds
        documents {
          id
          title
          kind
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    roleKey,
  );
  // As it was when the form was filled in. The page behind this is read again meanwhile,
  // and saving over a version that was never shown here would undo someone's change.
  const [role] = useState(latest);
  const environment = useRelayEnvironment();

  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [phone, setPhone] = useState(role?.phone ?? "");
  const [saved] = useState<People>(() =>
    role
      ? {
          primary: role.primaryParty ?? null,
          secondaries: role.secondaryParties,
        }
      : NOBODY,
  );
  const [people, setPeople] = useState(saved);
  const [links, setLinks] = useState<readonly LinkItem[]>(() =>
    role ? linkItems(role) : [],
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const samePeopleAsSaved = samePeople(people, saved);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setProblem("Give the role a name.");
    if (!samePeopleAsSaved && !people.primary && people.secondaries.length > 0)
      return setProblem("Choose who is primary.");
    setBusy(true);
    setProblem(null);
    setConflict(false);
    const idsOf = (of: LinkItem["field"]) =>
      links.filter((l) => l.field === of).map((l) => l.id);
    const details = {
      name: name.trim(),
      description,
      // Null clears it.
      phone: phone.trim() || null,
      // Left out where nothing was changed.
      noteIds: changedIds(idsOf("noteIds"), role?.noteIds ?? []),
      documentIds: changedIds(idsOf("documentIds"), role?.documentIds ?? []),
    };
    const parties = {
      primaryParty: people.primary && partyInput(people.primary),
      secondaryParties: people.secondaries.map(partyInput),
    };
    try {
      if (!role) await create({ unitId, ...details, ...parties });
      else {
        const changes = {
          id: role.id,
          expectedVersion: role.version,
          ...details,
        };
        await (samePeopleAsSaved
          ? updateDetails(changes)
          : update({ ...changes, ...parties }));
      }
      onDone(role ? "Role saved." : "Role added.");
    } catch (error) {
      setConflict(isConflict(error));
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  const create = (variables: RoleEditorCreateMutation["variables"]) =>
    mutate<RoleEditorCreateMutation>(
      environment,
      graphql`
        mutation RoleEditorCreateMutation(
          $unitId: ID!
          $name: String!
          $description: String
          $phone: String
          $primaryParty: PartyInput
          $secondaryParties: [PartyInput!]
          $noteIds: [ID!]
          $documentIds: [ID!]
        ) {
          createOnCallRole(
            locationId: $unitId
            name: $name
            description: $description
            phone: $phone
            primaryParty: $primaryParty
            secondaryParties: $secondaryParties
            noteIds: $noteIds
            documentIds: $documentIds
          ) {
            # eslint-disable-next-line relay/must-colocate-fragment-spreads
            ...RoleCard_role
          }
        }
      `,
      variables,
      {
        updater: (store) =>
          listRole(store, unitId, store.getRootField("createOnCallRole")),
      },
    );

  const update = (variables: RoleEditorUpdateMutation["variables"]) =>
    mutate<RoleEditorUpdateMutation>(
      environment,
      graphql`
        mutation RoleEditorUpdateMutation(
          $id: ID!
          $expectedVersion: Int!
          $name: String
          $description: String
          $phone: String
          $primaryParty: PartyInput
          $secondaryParties: [PartyInput!]
          $noteIds: [ID!]
          $documentIds: [ID!]
        ) {
          updateOnCallRole(
            id: $id
            expectedVersion: $expectedVersion
            name: $name
            description: $description
            phone: $phone
            primaryParty: $primaryParty
            secondaryParties: $secondaryParties
            noteIds: $noteIds
            documentIds: $documentIds
          ) {
            # eslint-disable-next-line relay/must-colocate-fragment-spreads
            ...RoleCard_role
          }
        }
      `,
      variables,
    );

  /**
   * Without the people. Relay sends null for a variable left out, and a null
   * `primaryParty` would take everyone off the role; this also keeps a primary who has
   * been deleted, whom the form can't show.
   */
  const updateDetails = (variables: RoleEditorDetailsMutation["variables"]) =>
    mutate<RoleEditorDetailsMutation>(
      environment,
      graphql`
        mutation RoleEditorDetailsMutation(
          $id: ID!
          $expectedVersion: Int!
          $name: String
          $description: String
          $phone: String
          $noteIds: [ID!]
          $documentIds: [ID!]
        ) {
          updateOnCallRole(
            id: $id
            expectedVersion: $expectedVersion
            name: $name
            description: $description
            phone: $phone
            noteIds: $noteIds
            documentIds: $documentIds
          ) {
            # eslint-disable-next-line relay/must-colocate-fragment-spreads
            ...RoleCard_role
          }
        }
      `,
      variables,
    );

  const rolePeople = (
    <RolePeople
      unitId={unitId}
      people={people}
      startPicking={peopleOnly && !saved.primary}
      onChange={setPeople}
    />
  );

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      {peopleOnly ? (
        <section aria-label={name}>
          <h3 className="m-0 mb-2 text-xl font-semibold wrap-break-word">
            {name}
          </h3>
          {rolePeople}
        </section>
      ) : (
        <>
          <label className={label}>
            Role
            <input
              required
              className={`${field} text-lg`}
              placeholder="Such as Duty Officer"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className={label}>
            What it does
            <textarea
              rows={3}
              className={field}
              value={description}
              maxLength={2000}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <div>
            <label className={label}>
              Phone
              <input
                type="tel"
                className={field}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            <Hint>
              A number that reaches whoever is on call, such as a duty phone
              that diverts to them.
            </Hint>
          </div>
          <Section title="On call">{rolePeople}</Section>
          <Section title="Notes and documents">
            <TaskLinks unitId={unitId} links={links} onChange={setLinks} />
          </Section>
        </>
      )}

      <div className="flex flex-wrap items-center justify-end gap-4">
        {problem && (
          <p
            role="alert"
            className="m-0 basis-full text-red-700 dark:text-red-400"
          >
            {problem}
          </p>
        )}
        {conflict && onReload && (
          <button type="button" className={outlineButton} onClick={onReload}>
            Discard mine and show the latest
          </button>
        )}
        <button
          type="submit"
          disabled={busy || (peopleOnly && samePeopleAsSaved)}
          className={primaryButton}
        >
          {busy ? "Saving…" : role ? "Save" : "Add role"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="m-0 mb-1 text-sm font-normal text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="mt-1.5 mb-0 text-sm text-ink-muted">{children}</p>;
}
