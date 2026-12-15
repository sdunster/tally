import type { ReactNode } from "react";

import { resolveApiUrl } from "../../../lib/api";
import { cn } from "../../../lib/tw";
import { kindInfo, pillAnchor, type Attachment } from "./attachments";
import { useDoc } from "./DocContext";
import KindIcon from "./KindIcon";

/**
 * Something attached to a bullet: click to open it, drag to put it on another. A photo
 * is shown as itself rather than as a pill.
 */
export default function Pill({
  item,
  detail,
  thumb,
  done = false,
  from,
  all,
  onOpen,
  onRemove,
}: {
  item: Attachment;
  detail?: ReactNode;
  thumb?: string | null;
  done?: boolean;
  from: string;
  all: readonly Attachment[];
  onOpen: () => void;
  onRemove: () => void;
}) {
  const { drag, setDrag, setOver } = useDoc();
  const dragged =
    drag?.type === "pill" &&
    drag.from === from &&
    drag.item.field === item.field &&
    drag.item.id === item.id;
  const kind = kindInfo(item.kind).label;
  return (
    <span
      style={{ anchorName: pillAnchor(from, item) }}
      draggable
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        // Firefox drags nothing without some data.
        e.dataTransfer.setData("text/plain", item.name);
        setDrag({ type: "pill", item, from, all });
      }}
      onDragEnd={() => {
        setDrag(null);
        setOver(null);
      }}
      className={cn(
        thumb ? "relative inline-block" : shape,
        "group/pill cursor-grab",
        dragged && "opacity-40",
      )}
    >
      <button
        type="button"
        title={`${kind}. Click to open, drag to move.`}
        onClick={onOpen}
        className={
          thumb
            ? "block h-28 max-w-full cursor-zoom-in overflow-hidden rounded-xl border border-line bg-surface-sunken p-0 hover:border-line-strong"
            : "flex min-w-0 cursor-pointer items-center gap-2 py-1 pl-3 text-left"
        }
      >
        {thumb ? (
          <img
            src={resolveApiUrl(thumb)}
            alt={item.name}
            draggable={false}
            className="h-full w-auto min-w-12 object-cover"
          />
        ) : (
          <>
            <KindIcon kind={item.kind} />
            <span className="sr-only">{kind}:</span>
            <span
              className={cn("truncate", done && "text-ink-muted line-through")}
            >
              {item.name}
            </span>
            {detail && (
              <span className="shrink-0 text-[0.85em] text-ink-muted">
                {detail}
              </span>
            )}
          </>
        )}
      </button>
      <button
        type="button"
        aria-label={`Take ${item.name} off`}
        onClick={onRemove}
        className={
          thumb
            ? "absolute top-1.5 right-1.5 size-7 cursor-pointer rounded-full bg-black/60 text-lg/none text-white opacity-0 group-hover/pill:opacity-100 hover:bg-black focus-visible:opacity-100"
            : "cursor-pointer self-stretch rounded-r-full pr-3 pl-2 text-ink-muted opacity-40 group-hover/pill:opacity-100 hover:text-ink focus-visible:opacity-100"
        }
      >
        ×
      </button>
    </span>
  );
}

const shape =
  "inline-flex max-w-full items-center rounded-full border border-line bg-surface-raised text-base text-ink hover:border-line-strong";

/** A pill that is still being put there. */
export function PendingPill({ item }: { item: Attachment }) {
  return (
    <span className={cn(shape, "gap-2 px-3 py-1 opacity-50")}>
      <KindIcon kind={item.kind} />
      <span className="truncate">{item.name}</span>
    </span>
  );
}
