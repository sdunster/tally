import { useCallback, useEffect, useRef, useState } from "react";
import { fetchQuery, graphql, useRelayEnvironment } from "react-relay";

import { errorCode } from "../../lib/relayErrors";
import { commit } from "../assetUpload";
import type { usePhotoStreamHideMutation } from "./__generated__/usePhotoStreamHideMutation.graphql";
import type { usePhotoStreamQuery } from "./__generated__/usePhotoStreamQuery.graphql";
import { isBusy } from "./PhotoUploads";
import { readPage } from "./readPhotos";
import {
  appendPage,
  insertPhoto,
  refreshNewest,
  type PhotoPage,
} from "./stream";
import { usePhotoUploads } from "./usePhotoUploads";

export const PAGE_SIZE = 60;

/**
 * A unit's photos, starting from the first page as the photos page loaded it. They are read
 * again when the member comes back to the tab, for what others have added and hidden.
 */
export function usePhotoStream(
  unitId: string,
  initialPage: PhotoPage,
  initialRemaining: number,
) {
  const environment = useRelayEnvironment();
  const [uploads, allUploads] = usePhotoUploads();
  const [page, setPage] = useState(initialPage);
  // How many more the unit can add today, not counting those on their way.
  const [remaining, setRemaining] = useState(initialRemaining);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // Goes up with each photo added or hidden here, which an answer from before misses.
  const changes = useRef(0);

  const read = useCallback(
    async (after: string | null) => {
      const data = await fetchQuery<usePhotoStreamQuery>(
        environment,
        graphql`
          query usePhotoStreamQuery($unitId: ID!, $first: Int!, $after: String)
          @throwOnFieldError {
            tallyLocation(id: $unitId) {
              photoUploadsRemainingToday
              photos(first: $first, after: $after) {
                ...readPhotos_photos
              }
            }
          }
        `,
        { unitId, first: PAGE_SIZE, after },
        { fetchPolicy: "network-only" },
      ).toPromise();
      if (!data) throw new Error("No answer");
      const { photoUploadsRemainingToday, photos } = data.tallyLocation;
      return { remaining: photoUploadsRemainingToday, page: readPage(photos) };
    },
    [environment, unitId],
  );

  const refresh = useCallback(async () => {
    const before = changes.current;
    // Not worth a message: the photos already here stay, and the next one may work.
    const newest = await read(null).catch(() => null);
    if (!newest || changes.current !== before) return;
    setPage((p) => refreshNewest(p, newest.page));
    setRemaining(newest.remaining);
  }, [read]);

  const loadMore = async () => {
    const { endCursor, hasNextPage } = page;
    if (!hasNextPage || !endCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadFailed(false);
    const next = await read(endCursor).catch(() => null);
    // Only if it still follows on from what is here.
    if (next)
      setPage((p) =>
        p.endCursor === endCursor ? appendPage(p, next.page) : p,
      );
    else setLoadFailed(true);
    setLoadingMore(false);
  };

  /** Hide a photo from everyone. It stays here until it is taken out with `remove`. */
  const hide = async (id: string) => {
    await commit<usePhotoStreamHideMutation>(
      environment,
      graphql`
        mutation usePhotoStreamHideMutation($id: ID!) {
          hidePhoto(id: $id) {
            id
          }
        }
      `,
      { id },
    ).catch((error: unknown) => {
      // Someone else hid it first, or it has expired: gone either way.
      if (errorCode(error) !== "NOT_FOUND") throw error;
    });
    changes.current++;
  };

  const remove = (id: string) =>
    setPage((p) => ({ ...p, nodes: p.nodes.filter((n) => n.id !== id) }));

  useEffect(
    () =>
      uploads.onAdded((addedTo, photo) => {
        if (addedTo !== unitId) return;
        changes.current++;
        setPage((p) => insertPhoto(p, photo));
        setRemaining((r) => Math.max(0, r - 1));
      }),
    [uploads, unitId],
  );

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const unitUploads = allUploads.filter((u) => u.unitId === unitId);
  const busy = unitUploads.filter(isBusy).length;
  // One may have failed because the unit is out of photos for today.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && busy === 0) void refresh();
    wasBusy.current = busy > 0;
  }, [busy, refresh]);

  return {
    photos: page.nodes,
    hasMore: page.hasNextPage,
    loadingMore,
    loadFailed,
    loadMore,
    hide,
    remove,
    uploads: unitUploads,
    /** How many more the unit can add today, once those on their way are. */
    remaining: Math.max(0, remaining - busy),
  };
}
