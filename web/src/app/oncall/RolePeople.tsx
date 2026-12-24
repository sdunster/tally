import { useState } from "react";

import { partyKey, type Party } from "../meetings/parties";
import { UnitPartyPicker } from "../meetings/PartyPicker";
import { outlineButton, quietButton } from "../meetings/styles";
import {
  add,
  everyone,
  makePrimary,
  MAX_SECONDARIES,
  remove,
  samePerson,
  swap,
  type People,
} from "./people";

/** Who is in a role: swap someone for another, add people or take them off. */
export default function RolePeople({
  unitId,
  people,
  startPicking = false,
  onChange,
}: {
  unitId: string;
  people: People;
  startPicking?: boolean;
  onChange: (people: People) => void;
}) {
  // Adding someone, or choosing who takes over from `swapping`.
  const [picking, setPicking] = useState<{ swapping: Party | null } | null>(
    startPicking ? { swapping: null } : null,
  );
  const swapping = picking?.swapping ?? null;
  const { primary, secondaries } = people;
  const all = everyone(people);
  const full = !!primary && secondaries.length >= MAX_SECONDARIES;

  const pick = (p: Party) => {
    if (swapping) onChange(swap(people, swapping, p));
    else if (!full) onChange(add(people, p));
    setPicking(null);
  };

  return (
    <div className="flex flex-col items-start gap-3">
      {all.length > 0 && (
        <ul className="m-0 w-full list-none p-0">
          {all.map((p) => {
            const isPrimary = samePerson(primary, p);
            return (
              <li
                key={partyKey(p)}
                className="flex flex-wrap items-center gap-x-2 border-b border-line-faint py-2"
              >
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-semibold wrap-break-word">
                    {p.name}
                  </span>
                  <span className="text-sm text-ink-muted">
                    {isPrimary ? "Primary" : "Secondary"}
                    {p.kind === "CONTACT" && " · Unit contact"}
                  </span>
                </span>
                <span className="ml-auto flex items-center gap-2">
                  {!isPrimary && (
                    <button
                      type="button"
                      aria-label={`Make ${p.name} primary`}
                      className={quietButton}
                      onClick={() => {
                        setPicking(null);
                        onChange(makePrimary(people, p));
                      }}
                    >
                      Make primary
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Swap ${p.name} for someone else`}
                    aria-expanded={samePerson(swapping, p)}
                    className={outlineButton}
                    onClick={() =>
                      setPicking(
                        samePerson(swapping, p) ? null : { swapping: p },
                      )
                    }
                  >
                    Swap
                  </button>
                  <button
                    type="button"
                    aria-label={`Take ${p.name} off`}
                    className={`${quietButton} px-2 py-0 text-xl/none`}
                    onClick={() => {
                      setPicking(null);
                      onChange(remove(people, p));
                    }}
                  >
                    ×
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {picking ? (
        <section
          aria-label={heading(people, swapping)}
          className="w-full rounded-xl border border-line p-3"
          onKeyDown={(e) => {
            // Enter in its search picks someone, and mustn't also save the role.
            if (e.key === "Enter" && e.target instanceof HTMLInputElement)
              e.preventDefault();
          }}
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <h4 className="m-0 min-w-0 truncate text-base font-semibold">
              {heading(people, swapping)}
            </h4>
            <button
              type="button"
              className={quietButton}
              onClick={() => setPicking(null)}
            >
              Cancel
            </button>
          </div>
          <UnitPartyPicker
            // The search starts again for each person being swapped.
            key={swapping ? partyKey(swapping) : ""}
            unitId={unitId}
            selected={all}
            onPick={pick}
          />
        </section>
      ) : full ? (
        <span className="text-sm text-ink-muted">
          That’s the most people a role can have.
        </span>
      ) : (
        <button
          type="button"
          className={outlineButton}
          onClick={() => setPicking({ swapping: null })}
        >
          {primary ? "Add someone else" : "Choose who is on call"}
        </button>
      )}
      <p className="m-0 text-sm text-ink-muted">
        The primary is the first to contact. Members you add are told.
      </p>
    </div>
  );
}

function heading(people: People, swapping: Party | null): string {
  if (swapping) return `Swap ${swapping.name} for`;
  return people.primary ? "Add someone else" : "Choose who is on call";
}
