import { STATUSES, type Status } from "../meetings/equipmentStatus";
import StatusPill from "../meetings/StatusPill";
import { statusHint } from "./kinds";

/** Choose a status, each with what it means. */
export default function StatusChoice({
  legend,
  value,
  except,
  onChange,
}: {
  legend: string;
  value: Status | null;
  /** One to leave out: the status it already has. */
  except?: string;
  onChange: (status: Status) => void;
}) {
  return (
    <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
      <legend className="mb-1 p-0 text-sm text-ink-muted">{legend}</legend>
      {STATUSES.filter((s) => s.value !== except).map((s) => (
        <label
          key={s.value}
          className="flex cursor-pointer flex-wrap items-center gap-x-3 rounded-lg px-2 py-1.5 hover:bg-surface-raised"
        >
          <input
            type="radio"
            name="status"
            checked={value === s.value}
            onChange={() => onChange(s.value)}
          />
          <StatusPill status={s.value} />
          <span className="text-sm text-ink-muted">{statusHint(s.value)}</span>
        </label>
      ))}
    </fieldset>
  );
}
