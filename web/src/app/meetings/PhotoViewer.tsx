import { useState } from "react";
import { graphql } from "react-relay";

import { FullScreenDialog } from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { PhotoSlides, type ShownPhoto } from "../photos/PhotoSlides";
import type { PhotoViewerStreamQuery } from "./__generated__/PhotoViewerStreamQuery.graphql";
import { useAdd, useMeeting } from "./MeetingContext";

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
  const [shownId, setShownId] = useState(photos[initial]?.id);
  return (
    <FullScreenDialog label={label} onClose={onClose}>
      <PhotoSlides photos={photos} shownId={shownId} onShow={setShownId} />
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
  const [shownId, setShownId] = useState<string>();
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
    id: p.asset.id,
    thumbUrl: p.asset.thumbUrl,
    fullUrl: p.asset.fullUrl,
    takenAt: p.sortTime,
  }));
  if (photos.length === 0)
    return (
      <p className="p-12 text-center text-xl">No photos in the last 30 days.</p>
    );
  return (
    <PhotoSlides
      photos={photos}
      shownId={shownId}
      onShow={setShownId}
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
