import { useState } from "react";

import { outlineButton, quietButton } from "../meetings/styles";

/** Delete something, after asking. */
export default function DeleteButton({
  name,
  question,
  verb = "Delete",
  noun,
  disabled = false,
  onDelete,
}: {
  name: string;
  /** What deleting it does. */
  question: string;
  /** What deleting it is called, where that is something else. */
  verb?: string;
  /** What it is, where the verb alone could be taken for something else. */
  noun?: string;
  disabled?: boolean;
  onDelete: () => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  const danger = "text-red-700 hover:text-red-700 dark:text-red-400";
  if (!asking)
    return (
      <button
        type="button"
        aria-label={`${verb} ${name}`}
        className={`${quietButton} ${danger}`}
        onClick={() => setAsking(true)}
      >
        {noun ? `${verb} ${noun}` : verb}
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
        {verb} it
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
