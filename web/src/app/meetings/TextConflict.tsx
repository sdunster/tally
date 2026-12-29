import { outlineButton } from "./styles";
import type { TextEvent } from "@tally/core/meetings";

/** Someone else changed the text under this edit: which to keep. */
export default function TextConflict({
  dispatch,
}: {
  dispatch: (event: TextEvent) => void;
}) {
  return (
    <div
      role="alert"
      className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-brand/10 px-4 py-2"
    >
      <span className="flex-1">
        Someone else changed this topic while you were writing.
      </span>
      <button
        type="button"
        className={outlineButton}
        onClick={() => dispatch({ type: "keepMine" })}
      >
        Keep mine
      </button>
      <button
        type="button"
        className={outlineButton}
        onClick={() => dispatch({ type: "useTheirs" })}
      >
        Use theirs
      </button>
    </div>
  );
}
