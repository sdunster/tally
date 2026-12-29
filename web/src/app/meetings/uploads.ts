/**
 * Adding a file from this computer: a PDF becomes one of the unit's documents, and a
 * picture is attached to the topic.
 */
import { graphql } from "react-relay";
import type { Environment } from "relay-runtime";

import { toJpeg, uploadAsset } from "../assetUpload";
import type { uploadsDocumentMutation } from "./__generated__/uploadsDocumentMutation.graphql";
import type { LinkField } from "@tally/core/meetings";
import type { MeetingSession } from "./session";

/** What a file input offers. */
export const ACCEPT = "application/pdf,image/*";

export interface Uploaded {
  field: LinkField;
  id: string;
  name: string;
}

/** The API takes JPEG and WebP; anything else the browser can show is made a JPEG. */
async function asPhoto(file: File): Promise<Blob> {
  if (file.type === "image/jpeg" || file.type === "image/webp") return file;
  const jpeg = await toJpeg(file);
  if (!jpeg) throw new Error(`“${file.name}” isn't a picture we can read.`);
  return jpeg.blob;
}

/** Upload a picture for the unit. Returns its asset's ID. */
export async function uploadPhoto(
  environment: Environment,
  unitId: string,
  file: File,
): Promise<string> {
  return uploadAsset(environment, unitId, {
    blob: await asPhoto(file),
    filename: file.name,
  });
}

export async function upload(
  session: MeetingSession,
  file: File,
): Promise<Uploaded> {
  if (file.type.startsWith("image/")) {
    const id = await uploadPhoto(session.environment, session.unitId, file);
    return { field: "photoAssetIds", id, name: file.name };
  }
  if (file.type !== "application/pdf")
    throw new Error(`“${file.name}” isn't a PDF or a picture.`);
  const assetId = await uploadAsset(session.environment, session.unitId, {
    blob: file,
    filename: file.name,
  });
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
