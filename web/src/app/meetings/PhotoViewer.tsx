import { useEffect, useRef, useState, type ReactNode } from "react";
import { graphql } from "react-relay";

import { FullScreenDialog } from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { resolveApiUrl } from "../../lib/api";
import { cn } from "../../lib/tw";
import type { PhotoViewerStreamQuery } from "./__generated__/PhotoViewerStreamQuery.graphql";
import { useAdd, useMeeting } from "./MeetingContext";
import { whenText } from "./time";

export interface ShownPhoto {
  /** The asset's ID. */
  readonly id: string;
  readonly thumbUrl: string | null | undefined;
  readonly fullUrl: string | null | undefined;
  readonly takenAt?: number | null;
}

/** Photos one at a time over the whole screen: arrow keys, or the strip below. */
export function PhotoViewer({
  label,
  photos,
  initial = 0,
  onClose,
}: {
  label: string;
  photos: readonly ShownPhoto[];
  initial?: number;
  onClose: () => void;
}) {
  return (
    <FullScreenDialog label={label} onClose={onClose}>
      <Photos photos={photos} initial={initial} />
    </FullScreenDialog>
  );
}

/** The unit's photo stream, newest first, any of which can go on the topic. */
export function PhotoStream({ onClose }: { onClose: () => void }) {
  return (
    <FullScreenDialog label="Unit photos" onClose={onClose}>
      <Stream />
    </FullScreenDialog>
  );
}

function Stream() {
  const { session, say } = useMeeting();
  const add = useAdd();
  const { tallyLocation } = useRetryableLazyLoadQuery<PhotoViewerStreamQuery>(
    graphql`
      query PhotoViewerStreamQuery($unitId: ID!) {
        tallyLocation(id: $unitId) {
          photos(first: 200) {
            nodes {
              sortTime
              asset {
                id
                thumbUrl: url(variant: THUMB)
                fullUrl: url(variant: FULL)
              }
            }
          }
        }
      }
    `,
    { unitId: session.unitId },
    { fetchPolicy: "store-and-network" },
  );
  const photos = tallyLocation.photos.nodes.map((p) => ({
    ...p.asset,
    takenAt: p.sortTime,
  }));
  if (photos.length === 0)
    return (
      <p className="p-12 text-center text-xl">
        No photos in the last 30 days. Add some from the Tally app.
      </p>
    );
  return (
    <Photos
      photos={photos}
      initial={0}
      action={(photo) => (
        <button
          type="button"
          className="cursor-pointer rounded-full border border-white/50 px-4 py-1 hover:bg-white/15"
          onClick={async () => {
            if (await add("photoAssetIds", photo.id, "Photos"))
              say("Photo added to the topic.");
          }}
        >
          Add to topic
        </button>
      )}
    />
  );
}

function Photos({
  photos,
  initial,
  action,
}: {
  photos: readonly ShownPhoto[];
  initial: number;
  action?: (photo: ShownPhoto) => ReactNode;
}) {
  // By ID, so a photo arriving at the front of the stream doesn't change the one shown.
  const [shownId, setShownId] = useState(photos[initial]?.id);
  const index = Math.max(
    0,
    photos.findIndex((p) => p.id === shownId),
  );
  const photo = photos[index];
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
      setShownId(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [photos, index]);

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
      onClick={() => setShownId(photos[index + step].id)}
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
          <img
            key={photo.id}
            src={resolveApiUrl(photo.fullUrl)}
            alt={`${index + 1} of ${photos.length}`}
            className="size-full object-contain"
          />
        ) : (
          <p className="p-12 text-center">This photo can't be shown.</p>
        )}
        {arrow(-1, "Previous photo", "‹")}
        {arrow(1, "Next photo", "›")}
      </div>
      <div className="flex items-center gap-4 px-5 py-2">
        <span className="whitespace-nowrap">
          {index + 1} of {photos.length}
          {photo.takenAt ? `, ${whenText(photo.takenAt)}` : ""}
        </span>
        <div ref={strip} className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {photos.length > 1 &&
            photos.map((p, i) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Photo ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => setShownId(p.id)}
                className={cn(
                  "size-14 shrink-0 cursor-pointer overflow-hidden rounded border-2 border-transparent opacity-60 hover:opacity-100",
                  i === index && "border-white opacity-100",
                )}
              >
                {p.thumbUrl && (
                  <img
                    src={resolveApiUrl(p.thumbUrl)}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                )}
              </button>
            ))}
        </div>
        {action?.(photo)}
      </div>
    </div>
  );
}
