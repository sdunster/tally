import { createContext, useContext, useSyncExternalStore } from "react";

import type { PhotoUpload, PhotoUploads } from "./PhotoUploads";

export const PhotoUploadsContext = createContext<PhotoUploads | undefined>(
  undefined,
);

/** What adds photos, and those on their way to any unit. */
export function usePhotoUploads(): [PhotoUploads, readonly PhotoUpload[]] {
  const uploads = useContext(PhotoUploadsContext);
  if (!uploads)
    throw new Error("usePhotoUploads must be used within PhotoUploadsProvider");
  return [uploads, useSyncExternalStore(uploads.subscribe, uploads.current)];
}
