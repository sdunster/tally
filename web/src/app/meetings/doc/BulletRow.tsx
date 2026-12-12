import type { ReactNode } from "react";

import { cn } from "../../../lib/tw";
import type { Attachment } from "./attachments";
import { GAP, NEW, useDoc, type DropTarget, type Place } from "./DocContext";

/**
 * A bullet's place in the list: its dot, which drags the bullet, and where pills, other
 * bullets and files can be dropped.
 */
export default function BulletRow({
  place,
  attachments = [],
  onFiles,
  faint = false,
  children,
}: {
  place: Place;
  attachments?: readonly Attachment[];
  onFiles: (files: File[]) => void;
  faint?: boolean;
  children: ReactNode;
}) {
  const { drag, setDrag, over, setOver, drop } = useDoc();
  const fixed = place === NEW || place === GAP;
  const edge = over?.place === place ? over.edge : null;

  /** What dropping here would do; null when it would do nothing. */
  const targetAt = (e: React.DragEvent<HTMLElement>): DropTarget | null => {
    if (!drag)
      return e.dataTransfer.types.includes("Files")
        ? { place, edge: "on" }
        : null;
    if (drag.type === "pill")
      return drag.from === place ? null : { place, edge: "on" };
    if (drag.id === place || place === GAP) return null;
    const box = e.currentTarget.getBoundingClientRect();
    const above = fixed || e.clientY < box.top + box.height / 2;
    return { place, edge: above ? "before" : "after" };
  };

  return (
    <li
      data-bullet={place}
      onDragOver={(e) => {
        const target = targetAt(e);
        setOver(target);
        if (target) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setOver(null);
      }}
      onDrop={(e) => {
        const target = targetAt(e);
        setOver(null);
        if (!target) return;
        e.preventDefault();
        if (drag) drop(target, attachments);
        else onFiles([...e.dataTransfer.files]);
      }}
      className={cn(
        "group/bullet relative flex rounded-lg py-1.5 pr-2",
        edge === "on" && "bg-navy/10 ring-2 ring-navy",
        drag?.type === "bullet" && drag.id === place && "opacity-40",
      )}
    >
      {(edge === "before" || edge === "after") && (
        <span
          className={cn(
            "absolute inset-x-0 h-0.5 bg-navy",
            edge === "before" ? "-top-px" : "-bottom-px",
          )}
        />
      )}
      <span
        draggable={!fixed}
        title={fixed ? undefined : "Drag to move"}
        onDragStart={(e) => {
          const row = e.currentTarget.closest("li");
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", row?.innerText ?? "");
          if (row) e.dataTransfer.setDragImage(row, 10, 10);
          setDrag({ type: "bullet", id: place });
        }}
        onDragEnd={() => {
          setDrag(null);
          setOver(null);
        }}
        className={cn(
          "flex h-[1.625em] w-9 shrink-0 items-center justify-center rounded select-none",
          !fixed && "cursor-grab hover:bg-surface-sunken",
        )}
      >
        <span
          className={cn(
            "size-2 rounded-full bg-ink",
            (faint || fixed) && "bg-line-strong",
          )}
        />
      </span>
      {children}
    </li>
  );
}
