/**
 * Sending a file to the unit's storage: the API signs a form, the file goes straight to
 * storage with it, and the API then checks it (see `createAssetUpload`).
 */
import { commitMutation, graphql } from "react-relay";
import type {
  Environment,
  GraphQLTaggedNode,
  MutationParameters,
} from "relay-runtime";

import { resolveApiUrl } from "../lib/api";
import type { assetUploadCompleteMutation } from "./__generated__/assetUploadCompleteMutation.graphql";
import type { assetUploadCreateMutation } from "./__generated__/assetUploadCreateMutation.graphql";

export const MAX_BYTES = 30 * 1024 * 1024;

/** Waits before the second and third tries at sending a file. */
const RETRY_DELAYS_MS = [1000, 3000];

/** A file that can't be uploaded, with why, to show as it is. */
export class UploadError extends Error {
  /** Whether trying the same file again could work. */
  readonly retryable: boolean;

  constructor(message: string, retryable = false) {
    super(message);
    this.name = "UploadError";
    this.retryable = retryable;
  }
}

export function commit<T extends MutationParameters>(
  environment: Environment,
  mutation: GraphQLTaggedNode,
  variables: T["variables"],
): Promise<T["response"]> {
  return new Promise((resolve, reject) => {
    commitMutation<T>(environment, {
      mutation,
      variables,
      onCompleted: (response) => resolve(response),
      onError: reject,
    });
  });
}

export interface AssetFile {
  readonly blob: Blob;
  readonly filename: string;
  readonly width?: number;
  readonly height?: number;
  /** What the original says of when it was taken (Unix seconds) and by what. */
  readonly takenAt?: number;
  readonly cameraMake?: string;
  readonly cameraModel?: string;
}

/** Uploads a JPEG, WebP or PDF. Resolves to the asset's ID, ready to be used. */
export async function uploadAsset(
  environment: Environment,
  unitId: string,
  { blob, filename, ...details }: AssetFile,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  if (blob.size > MAX_BYTES)
    throw new UploadError(
      `“${filename}” is too big. Files can be at most 30 MB.`,
    );
  // Never tried again by itself: it counts against the member's daily limit.
  const { createAssetUpload } = await commit<assetUploadCreateMutation>(
    environment,
    graphql`
      mutation assetUploadCreateMutation($input: CreateAssetUploadInput!) {
        createAssetUpload(input: $input) {
          uploadUrl
          fields {
            name
            value
          }
          asset {
            id
          }
        }
      }
    `,
    {
      input: {
        locationId: unitId,
        contentType: blob.type,
        byteSize: blob.size,
        filename,
        ...details,
      },
    },
  );
  return sendFile(environment, createAssetUpload, blob, filename, onProgress);
}

/** What an upload mutation answers with. */
interface SignedUpload {
  readonly uploadUrl: string;
  readonly fields: readonly { readonly name: string; readonly value: string }[];
  readonly asset: { readonly id: string };
}

/** Sends the file with the form the API signed for it. Resolves to the asset's ID. */
export async function sendFile(
  environment: Environment,
  { uploadUrl, fields, asset }: SignedUpload,
  blob: Blob,
  filename: string,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const form = new FormData();
  for (const f of fields) form.append(f.name, f.value);
  // Storage ignores anything after the file.
  form.append("file", blob, filename);
  const url = resolveApiUrl(uploadUrl);
  for (let attempt = 0; ; attempt++) {
    const status = await post(url, form, onProgress);
    if (status >= 200 && status < 300) break;
    // 0 is no answer at all.
    const retryable = status === 0 || status >= 500;
    if (!retryable || attempt === RETRY_DELAYS_MS.length)
      throw new UploadError(`“${filename}” couldn't be uploaded.`, true);
    await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
  }
  const { id } = asset;
  await commit<assetUploadCompleteMutation>(
    environment,
    graphql`
      mutation assetUploadCompleteMutation($id: ID!) {
        completeAssetUpload(id: $id) {
          id
        }
      }
    `,
    { id },
  );
  return id;
}

/** The answer's status, or 0 for none. Not `fetch`, which can't report progress. */
function post(
  url: string,
  form: FormData,
  onProgress?: (fraction: number) => void,
): Promise<number> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    if (onProgress)
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
      };
    xhr.onloadend = () => resolve(xhr.status);
    xhr.send(form);
  });
}

/** Any picture the browser can show, as a JPEG the right way up. */
export async function toJpeg(picture: Blob): Promise<{
  blob: Blob;
  width: number;
  height: number;
} | null> {
  const bitmap = await createImageBitmap(picture).catch(() => null);
  if (!bitmap) return null;
  const { width, height } = bitmap;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) {
    // A JPEG has no transparency: without this it would come out black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0);
  }
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  return blob && { blob, width, height };
}
