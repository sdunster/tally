import { GraphQLRequestError } from '@/api/graphql';
import { UploadError } from '@/uploads/errors';
import type { PickedPhoto, UploadsApi } from '@/uploads/types';
import { uploadPhoto } from '@/uploads/upload';

import type { Photo, PhotosApi } from './types';

export type AddPhotoOptions = {
  // An asset from an earlier attempt that uploaded but wasn't added to the stream: retry
  // skips the upload (which counts against the member's daily limit).
  assetId?: string;
  onAsset?: (assetId: string) => void;
  onProgress?: (fraction: number) => void;
  // The file is up and the photo is being added to the stream.
  onSaving?: () => void;
  signal?: AbortSignal;
  retryDelaysMs?: number[];
};

// Uploads a picked photo and then adds it to the unit's stream. Throws the uploads
// library's errors (RATE_LIMITED included, whichever step it came from) or a
// GraphQLRequestError.
export async function addPhoto(
  apis: { uploads: UploadsApi; photos: PhotosApi },
  locationId: string,
  picked: PickedPhoto,
  options: AddPhotoOptions = {},
): Promise<Photo> {
  let assetId = options.assetId;
  if (!assetId) {
    const asset = await uploadPhoto(apis.uploads, locationId, picked, {
      onProgress: options.onProgress,
      signal: options.signal,
      retryDelaysMs: options.retryDelaysMs,
    });
    assetId = asset.id;
    options.onAsset?.(assetId);
  }
  options.onSaving?.();
  return apis.photos.createPhoto(locationId, assetId);
}

export const GENERIC_FAILURE = 'That photo couldn’t be added. Try again.';

// What to tell the member about a failed add, and whether trying again could help. A
// RATE_LIMITED message is the server's, shown as it is; retrying wouldn't change it.
export function describeFailure(e: unknown): { message: string; retryable: boolean; rateLimited: boolean } {
  if (e instanceof UploadError) {
    const rateLimited = e.code === 'RATE_LIMITED';
    const retryable = !rateLimited && e.code !== 'UNSUPPORTED_FORMAT' && e.code !== 'TOO_LARGE';
    return { message: e.message, retryable, rateLimited };
  }
  if (e instanceof GraphQLRequestError) {
    return { message: e.message, retryable: e.code !== 'FORBIDDEN', rateLimited: e.code === 'RATE_LIMITED' };
  }
  return { message: GENERIC_FAILURE, retryable: true, rateLimited: false };
}
