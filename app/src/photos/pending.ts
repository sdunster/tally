import type { PickedPhoto } from '@/uploads';

// A photo the member has chosen that isn't in the stream yet.
export type PendingUpload = {
  id: string;
  locationId: string;
  picked: PickedPhoto;
  status: 'queued' | 'uploading' | 'saving' | 'failed';
  // 0..1 while uploading.
  progress: number;
  // Set once the file is up, so a retry doesn't upload it again.
  assetId?: string;
  error?: string;
  retryable?: boolean;
};

export const isBusy = (u: PendingUpload) => u.status !== 'failed';

// How many more photos the unit can take today, counting those still on their way.
export function remainingAfterPending(remainingToday: number | null, pending: PendingUpload[]): number | null {
  if (remainingToday === null) return null;
  return Math.max(0, remainingToday - pending.filter(isBusy).length);
}

// When the number left gets low enough to mention.
export const LOW_REMAINING = 20;

export function remainingMessage(remaining: number | null): string | null {
  if (remaining === null) return null;
  if (remaining <= 0) return 'This unit has added 100 photos today';
  if (remaining <= LOW_REMAINING)
    return `This unit can add ${remaining} more ${remaining === 1 ? 'photo' : 'photos'} today`;
  return null;
}
