// Mirrors SESLogin's Photos GraphQL types (api/README.md "Photos"). Timestamps are Unix
// seconds. Asset URLs may be relative to the API origin; pass them through `resolveApiUrl`.
import type { Asset } from '@/uploads/types';

export type PhotoLocation = { id: string; name: string };

export type Photo = {
  id: string;
  locationId: string;
  asset: Asset;
  // When it was taken, if the phone's file said so.
  takenAt: number | null;
  // takenAt, else createdAt: what the stream is ordered by.
  sortTime: number;
  // When it was uploaded.
  createdAt: number;
  // The uploading member's person ID.
  createdBy: string | null;
  // When it is deleted: 30 days after upload, or 7 days after someone hid it.
  expiresAt: number;
};

export type PhotosPage = {
  nodes: Photo[];
  endCursor: string | null;
  hasNextPage: boolean;
};

export type PhotosApi = {
  // A page of the unit's stream, newest first, with how many photos the unit can still
  // add today.
  stream(
    locationId: string,
    first: number,
    after?: string | null,
  ): Promise<PhotosPage & { uploadsRemainingToday: number }>;
  // Adds an uploaded (ready) asset to the unit's stream. A unit can add 100 a day: past
  // that this throws an UploadRateLimitedError.
  createPhoto(locationId: string, assetId: string): Promise<Photo>;
  // Hides a photo for everyone; it is deleted after 7 days. There is no undo.
  hidePhoto(id: string): Promise<Photo>;
};
