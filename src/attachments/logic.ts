import type { Asset, PickedPhoto } from '@/uploads/types';

// SESLogin's limit on photos attached to a task, a piece of equipment or a map pin.
export const MAX_ATTACHED_PHOTOS = 10;

// One photo in an edit form: already attached (or picked from the unit's Photos), or
// picked from the phone and uploading. `asset` is set once it can be saved.
export type AttachmentItem = {
  key: string;
  asset: Asset | null;
  // The picked file while it uploads (also its preview), and for a retry.
  picked: PickedPhoto | null;
  // 0..1 while uploading.
  progress: number;
  // Why the upload failed; null while it is going or once it is done.
  error: string | null;
  // Whether trying the upload again could help.
  retryable: boolean;
};

export function fromAssets(assets: Asset[]): AttachmentItem[] {
  return assets.map((asset) => ({
    key: `asset:${asset.id}`,
    asset,
    picked: null,
    progress: 1,
    error: null,
    retryable: false,
  }));
}

// How many more photos may be added.
export function remainingSlots(items: AttachmentItem[]): number {
  return Math.max(0, MAX_ATTACHED_PHOTOS - items.length);
}

// The asset IDs to save, in order.
export function assetIdsOf(items: AttachmentItem[]): string[] {
  return items.flatMap((i) => (i.asset ? [i.asset.id] : []));
}

export function isUploading(items: AttachmentItem[]): boolean {
  return items.some((i) => !i.asset && !i.error);
}

export function hasFailed(items: AttachmentItem[]): boolean {
  return items.some((i) => !i.asset && !!i.error);
}

// Assets from the unit's Photos to add: those not attached already, up to the limit.
export function addableAssets(items: AttachmentItem[], assets: Asset[]): Asset[] {
  const have = new Set(assetIdsOf(items));
  const seen = new Set<string>();
  return assets
    .filter((a) => {
      if (have.has(a.id) || seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    })
    .slice(0, remainingSlots(items));
}

// Whether the list to save differs from what the owner has: same IDs in the same order
// means leaving `photoAssetIds` out, so photos nobody touched stay as they are.
export function photosChanged(items: AttachmentItem[], saved: string[]): boolean {
  const ids = assetIdsOf(items);
  return ids.length !== saved.length || ids.some((id, i) => id !== saved[i]);
}

// What to tell the member when the form can't be saved yet because of its photos.
export function blockingMessage(items: AttachmentItem[]): string | null {
  if (isUploading(items)) return 'Photos are still uploading.';
  if (hasFailed(items)) return 'Some photos didn’t upload. Try them again or remove them.';
  return null;
}
