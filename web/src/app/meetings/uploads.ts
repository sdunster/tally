/**
 * Adding a file from this computer: a PDF becomes one of the unit's documents, and a
 * picture is attached to the topic. The file goes straight to storage with the form the
 * API signs (see `createAssetUpload`).
 */
import { graphql } from "react-relay";

import { resolveApiUrl } from "../../lib/api";
import type { uploadsCompleteMutation } from "./__generated__/uploadsCompleteMutation.graphql";
import type { uploadsCreateMutation } from "./__generated__/uploadsCreateMutation.graphql";
import type { uploadsDocumentMutation } from "./__generated__/uploadsDocumentMutation.graphql";
import type { LinkField } from "./links";
import type { MeetingSession } from "./session";

const MAX_BYTES = 30 * 1024 * 1024;

/** What a file input offers. */
export const ACCEPT = "application/pdf,image/*";

export interface Uploaded {
  field: LinkField;
  id: string;
  name: string;
}

/** The unit a file is for, and a way to send it: an open meeting's session is one. */
export type Uploader = Pick<MeetingSession, "unitId" | "mutate">;

async function send(
  session: Uploader,
  file: Blob,
  filename: string,
): Promise<string> {
  if (file.size > MAX_BYTES)
    throw new Error(`“${filename}” is too big. Files can be at most 30 MB.`);
  const { createAssetUpload } = await session.mutate<uploadsCreateMutation>(
    graphql`
      mutation uploadsCreateMutation($input: CreateAssetUploadInput!) {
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
        locationId: session.unitId,
        contentType: file.type,
        byteSize: file.size,
        filename,
      },
    },
  );
  const form = new FormData();
  for (const f of createAssetUpload.fields) form.append(f.name, f.value);
  // Storage ignores anything after the file.
  form.append("file", file, filename);
  const response = await fetch(resolveApiUrl(createAssetUpload.uploadUrl), {
    method: "POST",
    body: form,
  }).catch(() => null);
  if (!response?.ok) throw new Error(`“${filename}” couldn't be uploaded.`);
  const { id } = createAssetUpload.asset;
  await session.mutate<uploadsCompleteMutation>(
    graphql`
      mutation uploadsCompleteMutation($id: ID!) {
        completeAssetUpload(id: $id) {
          id
        }
      }
    `,
    { id },
  );
  return id;
}

/** The API takes JPEG and WebP; anything else the browser can show is made a JPEG. */
async function asPhoto(file: File): Promise<Blob> {
  if (file.type === "image/jpeg" || file.type === "image/webp") return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error(`“${file.name}” isn't a picture we can read.`);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (context) {
    // A JPEG has no transparency: without this it would come out black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0);
  }
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) throw new Error(`“${file.name}” isn't a picture we can read.`);
  return blob;
}

/** Upload a picture for the unit. Returns its asset's ID. */
export async function uploadPhoto(
  session: Uploader,
  file: File,
): Promise<string> {
  return send(session, await asPhoto(file), file.name);
}

export async function upload(
  session: MeetingSession,
  file: File,
): Promise<Uploaded> {
  if (file.type.startsWith("image/")) {
    const id = await uploadPhoto(session, file);
    return { field: "photoAssetIds", id, name: file.name };
  }
  if (file.type !== "application/pdf")
    throw new Error(`“${file.name}” isn't a PDF or a picture.`);
  const assetId = await send(session, file, file.name);
  const { createDocument } = await session.mutate<uploadsDocumentMutation>(
    graphql`
      mutation uploadsDocumentMutation($unitId: ID!, $assetId: ID!) {
        createDocument(locationId: $unitId, assetId: $assetId) {
          id
          title
        }
      }
    `,
    { unitId: session.unitId, assetId },
  );
  return {
    field: "documentIds",
    id: createDocument.id,
    name: createDocument.title,
  };
}
