import { useState } from "react";

import { outlineButton, quietButton } from "../meetings/styles";

/** Delete something, after asking. */
export default function DeleteButton({
  name,
  question,
  action,
  disabled = false,
  onDelete,
}: {
  name: string;
  /** What deleting it does. */
  question: string;
  /** What to call it with the name, where that isn't deleting. */
  action?: string;
  disabled?: boolean;
  onDelete: () => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const danger = "text-red-700 hover:text-red-700 dark:text-red-400";
  if (!asking)
    return (
      <button
        type="button"
        aria-label={`${action ?? "Delete"} ${name}`}
        className={`${quietButton} ${danger}`}
        onClick={() => setAsking(true)}
      >
        {action ? `${action} ${name}` : "Delete"}
      </button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-ink-muted">{question}</span>
      <button
        type="button"
        autoFocus
        disabled={disabled}
        className={`${outlineButton} ${danger}`}
        onClick={async () => {
          await onDelete();
          setAsking(false);
        }}
      >
        {action ?? "Delete"} it
      </button>
      <button
        type="button"
        className={quietButton}
        onClick={() => setAsking(false)}
      >
        Keep it
      </button>
    </div>
  );
}
