import { useState, type ReactNode } from "react";

import { Button } from "../../components/ui/Button";
import type { ButtonVariant } from "../../components/ui/buttonStyles";
import Dialog from "../../components/ui/Dialog";
import { errorText } from "../../lib/relayErrors";

export interface Choice {
  readonly label: string;
  readonly variant?: ButtonVariant;
  /** If it throws, the dialog stays open to say why. */
  readonly run: () => void | Promise<void>;
}

/** Asks before doing something, and shows how it's going. */
export default function ConfirmDialog({
  title,
  choices,
  progress,
  onCancel,
  onDone,
  children,
}: {
  title: string;
  choices: readonly Choice[];
  /** What to say while it runs. */
  progress?: string | null;
  onCancel: () => void;
  /** Once the choice made has been carried out. */
  onDone: () => void;
  children: ReactNode;
}) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async (choice: Choice) => {
    setRunning(true);
    setError(null);
    try {
      await choice.run();
      onDone();
    } catch (e) {
      setError(errorText(e));
      setRunning(false);
    }
  };

  return (
    <Dialog title={title} onClose={() => !running && onCancel()}>
      <div className="flex flex-col gap-4">
        {children}
        {error && (
          <p role="alert" className="m-0 text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {running && progress && (
            <span role="status" className="mr-auto text-ink-muted">
              {progress}
            </span>
          )}
          <Button variant="secondary" disabled={running} onClick={onCancel}>
            Cancel
          </Button>
          {choices.map((choice) => (
            <Button
              key={choice.label}
              variant={choice.variant}
              disabled={running}
              onClick={() => void choose(choice)}
            >
              {choice.label}
            </Button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
