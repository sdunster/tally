import type { UploadError } from '@/uploads/errors';
import type { pickPhotos } from '@/uploads/pick';
import type { PhotoSource, PickedPhoto } from '@/uploads/types';

export type PickAndAddDeps = {
  // How many photos the member may add right now.
  allowed: number;
  pick: typeof pickPhotos;
  // Starts adding them to the stream.
  add: (picked: PickedPhoto[]) => void;
  // The picker failed (camera permission refused, say).
  onError: (e: unknown) => void;
  // Some of the chosen files were refused (a PNG, say) while others were accepted.
  onRejected: (messages: string[]) => void;
};

// Asks for photos from the camera, library or Files, limited to what the unit can still
// take today, and hands them to the upload queue. Returns how many were added.
export async function pickAndAdd(source: PhotoSource, deps: PickAndAddDeps): Promise<number> {
  if (deps.allowed <= 0) return 0;
  const rejected: UploadError[] = [];
  let picked: PickedPhoto[];
  try {
    picked = await deps.pick(source, { limit: deps.allowed, onRejected: (_name, error) => rejected.push(error) });
  } catch (e) {
    deps.onError(e);
    return 0;
  }
  if (picked.length > 0) deps.add(picked);
  if (rejected.length > 0) deps.onRejected([...new Set(rejected.map((e) => e.message))]);
  return picked.length;
}
