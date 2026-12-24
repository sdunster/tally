import { useEffect, useRef, type ReactNode } from "react";

import MediaImage from "../../components/MediaImage";
import { resolveApiUrl } from "../../lib/api";
import { cn } from "../../lib/tw";
import { whenText } from "../meetings/time";

export interface ShownPhoto {
  readonly id: string;
  readonly thumbUrl: string | null | undefined;
  readonly fullUrl: string | null | undefined;
  readonly takenAt?: number | null;
}

/**
 * Photos one at a time, for a full-screen dialog: arrow keys, or the strip below. The one
 * shown is by ID, so one arriving at the front doesn't change it; without one it's the first.
 */
export function PhotoSlides<P extends ShownPhoto>({
  photos,
  shownId,
  onShow,
  details,
  action,
}: {
  photos: readonly P[];
  shownId: string | undefined;
  onShow: (id: string) => void;
  /** What to say of a photo, in place of when it was taken. */
  details?: (photo: P) => ReactNode;
  action?: (photo: P) => ReactNode;
}) {
  const index = Math.max(
    0,
    photos.findIndex((p) => p.id === shownId),
  );
  const photo = photos[index];
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      // A dialog opened over this one has the keys.
      if (target?.closest("dialog") !== strip.current?.closest("dialog"))
        return;
      // Space presses a photo's own buttons.
      if (e.key === " " && target?.closest("[data-actions]")) return;
      const step =
        e.key === "ArrowRight" || e.key === " "
          ? 1
          : e.key === "ArrowLeft"
            ? -1
            : 0;
      const next = photos[index + step];
      if (!step || !next) return;
      // Space would otherwise press whichever button has the focus.
      e.preventDefault();
      onShow(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [photos, index, onShow]);

  useEffect(() => {
    strip.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
    // The next one, so it is there when asked for.
    const next = photos[index + 1]?.fullUrl;
    if (next) new Image().src = resolveApiUrl(next);
  }, [photos, index]);

  const arrow = (step: 1 | -1, name: string, sign: string) => (
    <button
      type="button"
      aria-label={name}
      disabled={!photos[index + step]}
      onClick={() => onShow(photos[index + step].id)}
      className={cn(
        "absolute top-1/2 size-14 -translate-y-1/2 cursor-pointer rounded-full bg-black/50 text-3xl/none hover:bg-black/80 disabled:hidden",
        step === 1 ? "right-4" : "left-4",
      )}
    >
      {sign}
    </button>
  );

  if (!photo) return null;
  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        {photo.fullUrl ? (
          <MediaImage
            urgent
            key={photo.id}
            src={photo.fullUrl}
            alt={`${index + 1} of ${photos.length}`}
            // The small one in its place until it has loaded.
            style={{
              backgroundImage: photo.thumbUrl
                ? `url("${resolveApiUrl(photo.thumbUrl)}")`
                : undefined,
            }}
            className="size-full bg-contain bg-center bg-no-repeat object-contain"
          />
        ) : (
          <p className="p-12 text-center">This photo can't be shown.</p>
        )}
        {arrow(-1, "Previous photo", "‹")}
        {arrow(1, "Next photo", "›")}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2">
        <div className="whitespace-nowrap">
          {index + 1} of {photos.length}
          {details
            ? details(photo)
            : photo.takenAt
              ? `, ${whenText(photo.takenAt)}`
              : ""}
        </div>
        <div
          ref={strip}
          className="order-first flex min-w-0 basis-full gap-1 overflow-x-auto md:order-none md:flex-1 md:basis-0"
        >
          {photos.length > 1 &&
            photos.map((p, i) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Photo ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => onShow(p.id)}
                className={cn(
                  "size-14 shrink-0 cursor-pointer overflow-hidden rounded border-2 border-transparent opacity-60 hover:opacity-100",
                  i === index && "border-white opacity-100",
                )}
              >
                {p.thumbUrl && (
                  <MediaImage
                    src={p.thumbUrl}
                    alt=""
                    className="size-full object-cover"
                  />
                )}
              </button>
            ))}
        </div>
        <div data-actions className="flex gap-2">
          {action?.(photo)}
        </div>
      </div>
    </div>
  );
}
