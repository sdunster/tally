import { graphql, useFragment } from "react-relay";
import { Link } from "react-router";

import { partyKey, type Party } from "../meetings/parties";
import { outlineButton, quietButton } from "../meetings/styles";
import { linkItems } from "../tasks/attachments";
import { LinkRows } from "../tasks/TaskLinks";
import type { RoleCard_role$key } from "./__generated__/RoleCard_role.graphql";
import { dialable, sinceText, type Contact } from "./contact";

/** One on-call role: who is in it and how to reach them, and ways to change it. */
export default function RoleCard({
  role: roleKey,
  contactFor,
}: {
  role: RoleCard_role$key;
  contactFor: (p: Party) => Contact;
}) {
  const role = useFragment(
    // Some are read by linkItems and partyKey.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment RoleCard_role on OnCallRole {
        id
        name
        description
        phone
        membersChangedAt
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
  const { primaryParty: primary, secondaryParties: secondaries } = role;
  const empty = !primary && secondaries.length === 0;

  return (
    <li
      aria-label={role.name}
      className="flex flex-col gap-3 rounded-2xl border border-black/10 bg-surface-panel p-5 shadow-sm dark:border-white/10"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-xl font-semibold wrap-break-word text-navy">
            {role.name}
          </h2>
          {role.membersChangedAt != null && (
            <span className="text-sm text-ink-muted">
              {sinceText(role.membersChangedAt)}
            </span>
          )}
        </div>
        <Link
          to={{ search: `role=${role.id}` }}
          aria-label={`Edit ${role.name}`}
          className={`${quietButton} shrink-0 no-underline`}
        >
          Edit
        </Link>
      </div>
      {role.description && (
        <p className="m-0 wrap-break-word whitespace-pre-wrap">
          {role.description}
        </p>
      )}
      {role.phone && (
        <div className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-sm text-ink-muted">Phone</span>
          <ContactLinks name={role.name} phone={role.phone} sms />
        </div>
      )}
      {empty ? (
        <p className="m-0 text-ink-muted">Nobody is on call.</p>
      ) : (
        <ul className="m-0 list-none border-t border-line-faint p-0">
          {primary && (
            <Person person={primary} part="Primary" {...contactFor(primary)} />
          )}
          {secondaries.map((p) => (
            <Person
              key={partyKey(p)}
              person={p}
              part="Secondary"
              {...contactFor(p)}
            />
          ))}
        </ul>
      )}
      <LinkRows links={linkItems(role)} />
      <Link
        to={{ search: `people=${role.id}` }}
        aria-label={`${empty ? "Choose" : "Change"} who is on call for ${role.name}`}
        className={`${outlineButton} self-start no-underline`}
      >
        {empty ? "Choose who is on call" : "Change who is on call"}
      </Link>
    </li>
  );
}

function Person({
  person,
  part,
  ...contact
}: Contact & { person: Party; part: string }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line-faint py-2 last:border-b-0">
      <span className="min-w-0">
        <span className="block text-lg/snug font-semibold wrap-break-word">
          {person.name}
        </span>
        <span className="text-sm text-ink-muted">
          {person.kind === "CONTACT" ? `${part} · Unit contact` : part}
        </span>
      </span>
      <ContactLinks name={person.name} {...contact} />
    </li>
  );
}

const link = "text-navy underline";

/** Links to call, text or email someone, for whichever there are details for. */
function ContactLinks({ name, phone, sms, email }: Contact & { name: string }) {
  if (!phone && !email) return null;
  return (
    <span className="flex min-w-0 flex-wrap gap-x-4">
      {phone && (
        <a
          href={`tel:${dialable(phone)}`}
          aria-label={`Call ${name} on ${phone}`}
          className={link}
        >
          {phone}
        </a>
      )}
      {phone && sms && (
        <a
          href={`sms:${dialable(phone)}`}
          aria-label={`Text ${name}`}
          className={link}
        >
          Text
        </a>
      )}
      {email && (
        <a
          href={`mailto:${email}`}
          aria-label={`Email ${name}`}
          className={link}
        >
          Email
        </a>
      )}
    </span>
  );
}
