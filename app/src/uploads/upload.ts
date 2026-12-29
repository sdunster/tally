import { isRetryableCode } from '@tally/core/meetings';

import { GraphQLRequestError } from '@/api/graphql';

import { UploadAbortedError, UploadHttpError, UploadNetworkError } from './errors';
import { preparePhoto } from './prepare';
import type { Asset, PickedPhoto, UploadsApi } from './types';

export type UploadPhotoOptions = {
  // 0..1 while the file goes up.
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
  // Waits before attempts 2 and 3. Tests pass [0, 0].
  retryDelaysMs?: number[];
};

export const DEFAULT_RETRY_DELAYS_MS = [1000, 3000];

// A failure worth trying again: the network, or a server error. Never a 4xx, and never a
// GraphQL error that carries a code such as BAD_REQUEST, FORBIDDEN or RATE_LIMITED.
export function isRetryable(e: unknown): boolean {
  if (e instanceof UploadAbortedError) return false;
  if (e instanceof UploadNetworkError) return true;
  if (e instanceof UploadHttpError) return e.status >= 500;
  if (e instanceof GraphQLRequestError) {
    if (e.code) return isRetryableCode(e.code);
    // The client's own "Request failed (HTTP 5xx)".
    return /\(HTTP 5\d\d\)/.test(e.message);
  }
  // fetch's own network failure.
  return e instanceof TypeError;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadAbortedError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new UploadAbortedError());
    });
  });

// Up to 1 + delays.length attempts (3 by default).
export async function withRetries<T>(fn: () => Promise<T>, delays: number[], signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= delays.length || !isRetryable(e)) throw e;
      await sleep(delays[attempt], signal);
    }
  }
}

// Prepares a picked photo (HEIC becomes JPEG), asks the API for an upload, sends the file
// straight to storage and completes the upload. Returns the (ready) Asset. Throws the
// errors in errors.ts, or a GraphQLRequestError for other server refusals.
export async function uploadPhoto(
  api: UploadsApi,
  locationId: string,
  picked: PickedPhoto,
  options: UploadPhotoOptions = {},
): Promise<Asset> {
  const { signal, onProgress, retryDelaysMs = DEFAULT_RETRY_DELAYS_MS } = options;
  const file = await preparePhoto(picked);
  if (signal?.aborted) throw new UploadAbortedError();

  const { takenAt, cameraMake, cameraModel } = picked.metadata;
  // Not retried: it counts against the member's daily limit.
  const upload = await api.createAssetUpload({
    locationId,
    contentType: file.contentType,
    byteSize: file.byteSize,
    filename: file.filename,
    ...(file.width > 0 && file.height > 0 ? { width: file.width, height: file.height } : {}),
    ...(takenAt !== undefined ? { takenAt } : {}),
    ...(cameraMake ? { cameraMake } : {}),
    ...(cameraModel ? { cameraModel } : {}),
  });

  await withRetries(
    () =>
      api.postUpload(upload, { uri: file.uri, name: file.filename, type: file.contentType }, { onProgress, signal }),
    retryDelaysMs,
    signal,
  );
  return withRetries(() => api.completeAssetUpload(upload.asset.id), retryDelaysMs, signal);
}
