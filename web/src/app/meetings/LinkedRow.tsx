import type { ReactNode } from "react";

import type { LinkField } from "@tally/core/meetings";
import { useMeeting } from "./MeetingContext";
import { quietButton } from "./styles";

/** One linked thing on a topic: what it is, and a way to take it off again. */
export default function LinkedRow({
  kind,
  field,
  id,
  topicId,
  children,
}: {
  kind: string;
  field: LinkField;
  id: string;
  topicId: string;
  children: ReactNode;
}) {
  const { session, run } = useMeeting();
  return (
    <li className="group flex items-center gap-4 border-b border-line-faint py-2.5 last:border-b-0">
      <span className="w-24 shrink-0 text-sm text-ink-muted">{kind}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-lg">
        {children}
      </div>
      <button
        type="button"
        title={`Take this ${kind.toLowerCase()} off the topic`}
        aria-label={`Take this ${kind.toLowerCase()} off the topic`}
        onClick={() => void run(() => session.unlink(topicId, field, id))}
        className={`${quietButton} px-2 py-0 text-xl/none opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
      >
        ×
      </button>
    </li>
  );
}
