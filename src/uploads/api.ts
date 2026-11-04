import { GraphQLRequestError, type GraphQLRequest } from '@/api/graphql';

import { UploadAbortedError, UploadHttpError, UploadNetworkError, UploadRateLimitedError } from './errors';
import type { Asset, AssetUpload, UploadsApi } from './types';
import { resolveApiUrl } from './url';

// The fields of an Asset this app reads; the three `url` aliases are the image variants.
// Photos (and anything else that embeds an asset) can reuse it.
export const ASSET_FIELDS = `
  id kind contentType byteSize width height takenAt createdAt createdBy ready
  thumbUrl: url(variant: THUMB) displayUrl: url(variant: DISPLAY) fullUrl: url(variant: FULL)
`;

// A GraphQL RATE_LIMITED error becomes one the UI can show as it is.
export function mapGraphQLError(e: unknown): unknown {
  if (e instanceof GraphQLRequestError && e.code === 'RATE_LIMITED') return new UploadRateLimitedError(e.message);
  return e;
}

// SESLogin's asset upload API (`createAssetUpload`, `completeAssetUpload`; see its
// api/README.md "Assets") and the direct POST of the file to the presigned URL.
export function createUploadsApi(request: GraphQLRequest): UploadsApi {
  return {
    async createAssetUpload(input) {
      try {
        const data = await request<{ createAssetUpload: AssetUpload }>(
          `mutation TallyCreateAssetUpload($input: CreateAssetUploadInput!) {
            createAssetUpload(input: $input) { asset { ${ASSET_FIELDS} } uploadUrl fields { name value } expiresAt }
          }`,
          { input },
        );
        return data.createAssetUpload;
      } catch (e) {
        throw mapGraphQLError(e);
      }
    },

    postUpload: postMultipart,

    async completeAssetUpload(id) {
      try {
        const data = await request<{ completeAssetUpload: Asset }>(
          `mutation TallyCompleteAssetUpload($id: ID!) { completeAssetUpload(id: $id) { ${ASSET_FIELDS} } }`,
          { id },
        );
        return data.completeAssetUpload;
      } catch (e) {
        throw mapGraphQLError(e);
      }
    },
  };
}

// A multipart POST: every presigned field in order, then the file part named `file` last
// (S3 ignores anything after it). Uses XMLHttpRequest for upload progress. Any 2xx is a
// success (S3 answers 204). No auth header: the policy in the fields is the credential.
export const postMultipart: UploadsApi['postUpload'] = (upload, file, options = {}) =>
  new Promise<void>((resolve, reject) => {
    const { onProgress, signal } = options;
    if (signal?.aborted) return reject(new UploadAbortedError());

    const form = new FormData();
    for (const field of upload.fields) form.append(field.name, field.value);
    // React Native's FormData reads a { uri, name, type } object as a file.
    form.append('file', file as unknown as Blob);

    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort);
    const done = (fn: () => void) => {
      signal?.removeEventListener('abort', onAbort);
      fn();
    };

    xhr.open('POST', resolveApiUrl(upload.uploadUrl));
    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total));
      };
    }
    xhr.onload = () =>
      done(() =>
        xhr.status >= 200 && xhr.status < 300
          ? resolve()
          : reject(
              new UploadHttpError(xhr.status, typeof xhr.responseText === 'string' ? xhr.responseText : undefined),
            ),
      );
    xhr.onerror = () => done(() => reject(new UploadNetworkError()));
    xhr.ontimeout = () => done(() => reject(new UploadNetworkError()));
    xhr.onabort = () => done(() => reject(new UploadAbortedError()));
    xhr.send(form);
  });
