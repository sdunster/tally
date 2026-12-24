import { cn } from "../../lib/tw";

export type State = "open" | "done" | "missed";

/** A circle: empty, ticked, or marked as having something not checked. */
export default function StateIcon({ state }: { state: State }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn(
        "size-6 shrink-0 fill-none stroke-2",
        state === "open" && "stroke-line-strong",
        state === "done" && "fill-confirm stroke-confirm",
        state === "missed" && "stroke-amber-700 dark:stroke-amber-400",
      )}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" />
      {state === "done" && <path d="m7.5 12.5 3 3 6-6.5" stroke="white" />}
      {state === "missed" && <path d="M12 7v6M12 16.5v.01" />}
    </svg>
  );
}
