import { useState } from "react";
import { graphql } from "react-relay";

import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import type { PartyPickerQuery } from "./__generated__/PartyPickerQuery.graphql";
import { useMeeting } from "./MeetingContext";
import { hasParty, matches, NOBODY, partyKey, type Party } from "./parties";
import { field } from "./styles";

interface Props {
  selected: readonly Party[];
  nobody?: boolean;
  onPick: (party: Party) => void;
}

/** {@link UnitPartyPicker} for the open meeting's unit. */
export default function PartyPicker(props: Props) {
  const { session } = useMeeting();
  return <UnitPartyPicker unitId={session.unitId} {...props} />;
}

/**
 * The unit's members and contacts to pick from, narrowed by typing; what was typed can
 * be used as it is, for someone in neither. Enter picks the first match. `nobody` offers
 * {@link NOBODY} too.
 */
export function UnitPartyPicker({
  unitId,
  selected,
  onPick,
  nobody = false,
}: Props & { unitId: string }) {
  const [query, setQuery] = useState("");
  const { tallyLocation } = useRetryableLazyLoadQuery<PartyPickerQuery>(
    graphql`
      query PartyPickerQuery($unitId: ID!) {
        tallyLocation(id: $unitId) {
          members {
            personId
            name
          }
          sharedContacts {
            id
            name
          }
        }
      }
    `,
    { unitId },
  );

  const known: Party[] = [
    ...tallyLocation.members.map((m) => ({
      kind: "MEMBER",
      id: m.personId,
      name: m.name,
    })),
    ...tallyLocation.sharedContacts.map((c) => ({
      kind: "CONTACT",
      id: c.id,
      name: c.name,
    })),
  ];
  // Someone picked who isn't on either list (free text, or since removed) still shows.
  const others = selected.filter((p) => p !== NOBODY && !hasParty(known, p));
  const typed = query.trim().replace(/\s+/g, " ");
  const none = nobody ? [NOBODY] : [];
  // First to be seen, but after the people when searching, as Enter picks the first.
  const all = typed
    ? [...others, ...known, ...none]
    : [...none, ...others, ...known];
  const shown = all.filter((p) => matches(p.name, query));
  const options =
    typed && !shown.some((p) => p.name.toLowerCase() === typed.toLowerCase())
      ? [...shown, { kind: "TEXT", id: null, name: typed }]
      : shown;

  const pick = (party: Party) => {
    onPick(party);
    setQuery("");
  };

  return (
    <div className="flex flex-col gap-3">
      <input
        autoFocus
        className={field}
        placeholder="Search, or type any name"
        aria-label="Search people"
        maxLength={200}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !typed) return;
          e.preventDefault();
          pick(options[0]);
        }}
      />
      <ul className="m-0 flex max-h-[min(20rem,30dvh)] list-none flex-col overflow-y-auto p-0">
        {options.map((p) => {
          const on = hasParty(selected, p);
          return (
            <li key={partyKey(p)}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => pick(p)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface-raised",
                  on && "font-semibold",
                )}
              >
                <span className="w-4 shrink-0 text-navy">{on ? "✓" : ""}</span>
                {p.kind === "TEXT" && !on ? `Use “${p.name}”` : p.name}
                {p.kind === "CONTACT" && (
                  <span className="ml-auto text-sm font-normal text-ink-muted">
                    Contact
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
