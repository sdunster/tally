/** The photo fields every query and mutation here asks for, read into plain values. */
import { graphql, readInlineData } from "react-relay";

import type { readPhotos_photo$key } from "./__generated__/readPhotos_photo.graphql";
import type { readPhotos_photos$key } from "./__generated__/readPhotos_photos.graphql";
import type { Photo, PhotoPage } from "./stream";

export function readPhoto(key: readPhotos_photo$key): Photo {
  const photo = readInlineData(
    graphql`
      fragment readPhotos_photo on Photo @inline {
        id
        takenAt
        sortTime
        createdAt
        createdBy
        expiresAt
        asset {
          thumbUrl: url(variant: THUMB)
          fullUrl: url(variant: FULL)
        }
      }
    `,
    key,
  );
  return {
    id: photo.id,
    takenAt: photo.takenAt,
    sortTime: photo.sortTime,
    createdAt: photo.createdAt,
    createdBy: photo.createdBy,
    expiresAt: photo.expiresAt,
    thumbUrl: photo.asset.thumbUrl,
    fullUrl: photo.asset.fullUrl,
  };
}

export function readPage(key: readPhotos_photos$key): PhotoPage {
  const { nodes, endCursor, hasNextPage } = readInlineData(
    graphql`
      fragment readPhotos_photos on PhotoConnection @inline {
        nodes {
          ...readPhotos_photo
        }
        endCursor
        hasNextPage
      }
    `,
    key,
  );
  return { nodes: nodes.map(readPhoto), endCursor, hasNextPage };
}
