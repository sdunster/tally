import { resolveApiUrl } from "../../lib/api";
import { SKIP_DOWNLOAD_WARNING_KEY } from "../../lib/session";
import { toJpeg } from "../assetUpload";
import type { Photo } from "./stream";

export const isWarningSkipped = () =>
  localStorage.getItem(SKIP_DOWNLOAD_WARNING_KEY) === "1";

export const skipWarning = () =>
  localStorage.setItem(SKIP_DOWNLOAD_WARNING_KEY, "1");

/** Saves a photo to the computer as a JPEG: it is served as WebP, which less can open. */
export async function downloadPhoto(photo: Photo): Promise<void> {
  const { fullUrl } = photo;
  const response = fullUrl
    ? await fetch(resolveApiUrl(fullUrl)).catch(() => null)
    : null;
  const jpeg = response?.ok ? await toJpeg(await response.blob()) : null;
  if (!jpeg)
    throw new Error(
      "The photo couldn't be downloaded. Check your connection and try again.",
    );
  const url = URL.createObjectURL(jpeg.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `photo-${photo.id}.jpg`;
  link.click();
  // The browser may not have started reading it yet.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
