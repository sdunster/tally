import { memo } from "react";

import { resolveApiUrl } from "../../lib/api";
import { cn } from "../../lib/tw";
import { whenText } from "../meetings/time";
import { groupByDay, type Photo } from "./stream";

/** The photos under a heading for each day. Pressing one opens it, or selects it. */
export default function PhotoGrid({
  photos,
  selection,
  onPress,
}: {
  photos: readonly Photo[];
  /** The IDs selected, or null when not selecting. */
  selection: ReadonlySet<string> | null;
  /** `range` is whether Shift was held. */
  onPress: (id: string, range: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      {groupByDay(photos).map(({ day, title, photos: ofDay }) => (
        <section key={day}>
          <h2 className="m-0 mb-2 text-lg font-semibold">{title}</h2>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-1 p-0 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
            {ofDay.map((photo) => (
              <li key={photo.id}>
                <Tile
                  photo={photo}
                  selected={selection ? selection.has(photo.id) : null}
                  onPress={onPress}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const Tile = memo(function Tile({
  photo,
  selected,
  onPress,
}: {
  photo: Photo;
  selected: boolean | null;
  onPress: (id: string, range: boolean) => void;
}) {
  const { thumbUrl } = photo;
  return (
    <button
      type="button"
      aria-label={`Photo, ${whenText(photo.sortTime)}`}
      aria-pressed={selected ?? undefined}
      onClick={(e) => onPress(photo.id, e.shiftKey)}
      className="group relative block aspect-square w-full cursor-pointer overflow-hidden rounded bg-surface-sunken p-0 focus-visible:ring-4 focus-visible:ring-menu focus-visible:outline-none"
    >
      {thumbUrl && (
        <img
          src={resolveApiUrl(thumbUrl)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className={cn(
            "size-full object-cover transition group-hover:brightness-90",
            selected && "scale-90 rounded",
          )}
        />
      )}
      {selected !== null && (
        <span
          aria-hidden
          className={cn(
            "absolute top-2 right-2 flex size-6 items-center justify-center rounded-full border-2 border-white bg-black/30 text-sm font-bold text-white shadow",
            selected && "bg-blue-600",
          )}
        >
          {selected && "✓"}
        </span>
      )}
    </button>
  );
});
