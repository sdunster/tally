import { cn } from "../../lib/tw";
import { statusLabel } from "./equipmentStatus";

const COLOURS: Record<string, string> = {
  IN_SERVICE:
    "border-green-700 text-green-800 dark:border-green-500 dark:text-green-300",
  HAS_ISSUE:
    "border-amber-600 text-amber-800 dark:border-amber-400 dark:text-amber-300",
  OUT_OF_SERVICE:
    "border-red-700 text-red-800 dark:border-red-400 dark:text-red-300",
  MISSING:
    "border-orange-700 text-orange-800 dark:border-orange-400 dark:text-orange-300",
  BORROWED: "border-sky-700 text-sky-800 dark:border-sky-400 dark:text-sky-300",
};

export default function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-block rounded-full border px-3 py-0.5 text-[0.85em] whitespace-nowrap",
        COLOURS[status] ?? "border-line-strong",
      )}
    >
      {statusLabel(status)}
    </span>
  );
}
