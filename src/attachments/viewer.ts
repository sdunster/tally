import { router } from 'expo-router';

import type { Asset } from '@/uploads/types';

// What the attached-photo viewer shows: set just before it opens. Kept here rather than in
// the route's params, which would carry every signed URL through the URL.
let viewing: { assets: Asset[]; index: number } | null = null;

export function openAttachedPhotos(assets: Asset[], index: number) {
  const ready = assets.filter((a) => a.ready);
  if (ready.length === 0) return;
  const at = Math.max(0, ready.indexOf(assets[index]));
  viewing = { assets: ready, index: at };
  router.push('/attached-photo');
}

export function attachedPhotosToView(): { assets: Asset[]; index: number } | null {
  return viewing;
}
