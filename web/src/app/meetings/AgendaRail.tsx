import { useState } from "react";
import { graphql, useFragment } from "react-relay";

import { cn } from "../../lib/tw";
import type {
  AgendaRail_item$data,
  AgendaRail_item$key,
} from "./__generated__/AgendaRail_item.graphql";
import { useMeeting } from "./MeetingContext";
import { moved } from "./order";
import { field } from "./styles";
import { topicTitle } from "./textState";

const itemFragment = graphql`
  fragment AgendaRail_item on AgendaItem @relay(plural: true) {
    id
    text
    presenterParty {
      name
    }
    tasks {
      title
    }
    equipment {
      name
    }
    onCallRoles {
      name
    }
  }
`;

type Item = AgendaRail_item$data[number];

/**
 * The agenda: every topic in order, the one on show marked. Drag a topic, or Alt with
 * the up and down arrows, to move it; the box below adds one.
 */
export default function AgendaRail({
  title,
  items: itemKeys,
  inputRef,
  onMove,
}: {
  /** The meeting's. */
  title: string;
  items: AgendaRail_item$key;
  inputRef: React.Ref<HTMLInputElement>;
  onMove: (itemIds: string[]) => void;
}) {
  const items = useFragment(itemFragment, itemKeys);
  const { session, topicId, showTopic, run } = useMeeting();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  /** Where a dragged topic would go: before the one at this place. */
  const [gap, setGap] = useState<number | null>(null);

  const ids = items.map((i) => i.id);
  const drop = () => {
    if (dragging !== null && gap !== null) {
      const from = ids.indexOf(dragging);
      const next = moved(ids, from, gap > from ? gap - 1 : gap);
      if (next !== ids) onMove(next);
    }
    setDragging(null);
    setGap(null);
  };

  return (
    <nav
      aria-label="Agenda"
      className="flex w-84 shrink-0 flex-col border-r border-line bg-surface-raised max-md:w-56"
    >
      {/* Room on the left for the back button floating over it. */}
      <h2 className="m-0 flex min-h-17 items-center py-3 pr-3 pl-17 text-xl/tight font-bold">
        <span className="line-clamp-2 min-w-0 wrap-break-word">{title}</span>
      </h2>
      <ol
        className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-3 pt-0"
        onDragOver={(e) => {
          if (dragging !== null) e.preventDefault();
        }}
        onDrop={(e) => {
          if (dragging === null) return;
          e.preventDefault();
          drop();
        }}
      >
        {items.map((item, i) => (
          <li
            key={item.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              // Firefox drags nothing without some data.
              e.dataTransfer.setData("text/plain", titleOf(item, i));
              setDragging(item.id);
            }}
            onDragEnd={() => {
              setDragging(null);
              setGap(null);
            }}
            onDragOver={(e) => {
              if (dragging === null) return;
              const box = e.currentTarget.getBoundingClientRect();
              setGap(e.clientY < box.top + box.height / 2 ? i : i + 1);
            }}
            className={cn(
              "border-y-2 border-transparent",
              dragging !== null && gap === i && "border-t-navy",
              dragging !== null &&
                gap === items.length &&
                i === items.length - 1 &&
                "border-b-navy",
              dragging === item.id && "opacity-40",
            )}
          >
            <button
              type="button"
              aria-current={item.id === topicId ? "true" : undefined}
              onClick={() => showTopic(item.id)}
              className={cn(
                "flex w-full cursor-pointer gap-3 rounded-xl px-3 py-2.5 text-left text-lg/snug hover:bg-surface-sunken",
                item.id === topicId &&
                  "bg-navy text-white hover:bg-navy dark:text-neutral-900",
              )}
            >
              <span className="w-6 shrink-0 text-right opacity-60">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-3 wrap-break-word">
                  {titleOf(item, i)}
                </span>
                {item.presenterParty && (
                  <span className="block truncate text-sm opacity-70">
                    {item.presenterParty.name}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <form
        className="border-t border-line p-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim() || busy) return;
          setBusy(true);
          const worked = await run(async () =>
            showTopic(await session.addTopic(text.trim())),
          );
          if (worked) setText("");
          setBusy(false);
        }}
      >
        <input
          ref={inputRef}
          className={`${field} text-lg`}
          placeholder="Add a topic"
          aria-label="Add a topic"
          title="Add a topic (N)"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.blur();
          }}
        />
      </form>
    </nav>
  );
}

function titleOf(item: Item, index: number): string {
  return topicTitle(
    item.text,
    [item.tasks[0]?.title, item.equipment[0]?.name, item.onCallRoles[0]?.name],
    index + 1,
  );
}
