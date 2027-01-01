import { graphql } from "react-relay";
import type { Environment } from "relay-runtime";

import { commit, sendFile, UploadError } from "../assetUpload";
import { choosePhotos, prepare, release } from "../photos/choose";
import type { uploadReadinessMutation } from "./__generated__/uploadReadinessMutation.graphql";

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const VIDEO_TYPES = ["video/mp4", "video/quicktime"];

export const ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,video/mp4,video/quicktime,.mov";

async function ready(file: File): Promise<{ blob: Blob; filename: string }> {
  if (VIDEO_TYPES.includes(file.type)) {
    if (file.size > MAX_VIDEO_BYTES)
      throw new UploadError(
        `“${file.name}” is too big. Videos can be at most 100 MB, about a minute.`,
      );
    return { blob: file, filename: file.name };
  }
  if (file.type.startsWith("video/"))
    throw new UploadError(
      `“${file.name}” isn't an MP4 or QuickTime (.mov) video.`,
    );
  const { photos, refused } = await choosePhotos([file]);
  if (refused.length > 0) throw new UploadError(refused[0]);
  try {
    return await prepare(photos[0]);
  } finally {
    release(photos);
  }
}

/** Uploads a photo or video for use in an instance's checks. */
export async function uploadForChecks(
  environment: Environment,
  instanceId: string,
  file: File,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const { blob, filename } = await ready(file);
  const { createReadinessUpload } = await commit<uploadReadinessMutation>(
    environment,
    graphql`
      mutation uploadReadinessMutation($input: CreateReadinessUploadInput!) {
        createReadinessUpload(input: $input) {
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
        instanceId,
        library: true,
        contentType: blob.type,
        byteSize: blob.size,
        filename,
      },
    },
  );
  await sendFile(
    environment,
    createReadinessUpload,
    blob,
    filename,
    onProgress,
  );
}
