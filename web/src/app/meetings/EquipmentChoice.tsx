import { useState } from "react";

import { matches } from "./parties";
import StatusPill from "./StatusPill";
import { field } from "./styles";

/** The unit's equipment to tick, with a search once there is much of it. */
export default function EquipmentChoice({
  equipment,
  selected,
  onChange,
}: {
  equipment: readonly {
    readonly id: string;
    readonly name: string;
    readonly status: string;
  }[];
  selected: readonly string[];
  onChange: (ids: readonly string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const shown = equipment.filter((i) => matches(i.name, query));
  return (
    <>
      {equipment.length > 8 && (
        <input
          className={field}
          placeholder="Search equipment"
          aria-label="Search equipment"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
      )}
      <div className="flex max-h-52 flex-col overflow-y-auto rounded-lg border border-line-faint p-1">
        {shown.map((i) => (
          <label
            key={i.id}
            className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-raised"
          >
            <input
              type="checkbox"
              checked={selected.includes(i.id)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...selected, i.id]
                    : selected.filter((id) => id !== i.id),
                )
              }
            />
            {i.name}
            {i.status !== "IN_SERVICE" && (
              <span className="ml-auto">
                <StatusPill status={i.status} />
              </span>
            )}
          </label>
        ))}
        {shown.length === 0 && (
          <span className="p-2 text-ink-muted">No equipment found.</span>
        )}
      </div>
    </>
  );
}
