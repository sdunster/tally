import { graphql } from "react-relay";
import { Link, useNavigate, useSearchParams } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import UnitPage from "../documents/UnitPage";
import Message from "../meetings/Message";
import { useMessage } from "../meetings/screen";
import { primaryButton } from "../meetings/styles";
import SopBanner from "../photos/SopBanner";
import { useRefresh } from "../tasks/useRefresh";
import type { OnCallPageQuery } from "./__generated__/OnCallPageQuery.graphql";
import { contactFor } from "./contact";
import RoleCard from "./RoleCard";
import RoleDialog from "./RoleDialog";
import { useMobiles } from "./useMobiles";

// The contacts' fields are read by `contactFor`.
/* eslint-disable relay/unused-fields */
const rolesQuery = graphql`
  query OnCallPageQuery($unitId: ID!) {
    tallyLocation(id: $unitId) {
      sopNotes {
        place
        note {
          id
          title
          content
        }
      }
      sharedContacts {
        id
        phone
        phoneCanSms
        email
      }
      onCallRoles {
        id
        name
        primaryParty {
          kind
          id
        }
        secondaryParties {
          kind
          id
        }
        ...RoleCard_role
      }
    }
  }
`;
/* eslint-enable relay/unused-fields */

/**
 * A unit's on-call roles and who holds each now, as in the app's On Call. What is open is
 * in the URL: `role` for the one being edited (or `new`), or `people` for the one whose
 * people are being changed.
 */
export default function OnCallPage() {
  return <UnitPage>{(unit) => <OnCall key={unit.id} unit={unit} />}</UnitPage>;
}

function OnCall({ unit }: { unit: { id: string; name: string } }) {
  const variables = { unitId: unit.id };
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [message, say] = useMessage();
  const { tallyLocation } = useRetryableLazyLoadQuery<OnCallPageQuery>(
    rolesQuery,
    variables,
    { fetchPolicy: "store-and-network" },
  );
  const changed = useRefresh<OnCallPageQuery>(rolesQuery, variables);

  const roles = [...tallyLocation.onCallRoles].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const mobiles = useMobiles(
    unit.id,
    roles
      .flatMap((r) => [r.primaryParty, ...r.secondaryParties])
      .flatMap((p) => (p?.kind === "MEMBER" && p.id ? [p.id] : [])),
  );
  const sop = tallyLocation.sopNotes.find((s) => s.place === "ON_CALL")?.note;

  const editing = params.get("role");
  const swapping = params.get("people");
  const roleId = editing ?? swapping;
  const close = () => void navigate({ search: "" });

  return (
    <div className="mx-auto max-w-5xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {unit.name}
        </Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="m-0 font-title text-3xl text-navy">On call</h1>
        <Link
          to={{ search: "role=new" }}
          className={`${primaryButton} ml-auto no-underline`}
        >
          New role
        </Link>
      </div>
      {sop && <SopBanner {...sop} />}
      {roles.length === 0 ? (
        <Muted className="py-8 text-center">
          No on-call roles yet. Add one, such as Duty Officer, with New role.
        </Muted>
      ) : (
        <ul className="m-0 grid list-none items-start gap-4 p-0 md:grid-cols-2">
          {roles.map((r) => (
            <RoleCard
              key={r.id}
              role={r}
              contactFor={(p) =>
                contactFor(p, mobiles, tallyLocation.sharedContacts)
              }
            />
          ))}
        </ul>
      )}
      {roleId && (
        <RoleDialog
          key={roleId}
          roleId={roleId === "new" ? null : roleId}
          peopleOnly={!editing}
          unitId={unit.id}
          onDone={(text) => {
            say(text);
            changed();
            close();
          }}
          onClose={close}
        />
      )}
      <Message text={message} />
    </div>
  );
}
