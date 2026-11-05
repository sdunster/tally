import { resolveApiUrl } from '@/uploads/url';

import type { Photo } from './types';

// The source of a photo's grid thumbnail. The URL carries a signature that changes daily,
// so the cache is keyed on the photo instead.
export function thumbSource(photo: Photo) {
  const uri = resolveApiUrl(photo.asset.thumbUrl);
  return uri ? { uri, cacheKey: `${photo.asset.id}:thumb` } : null;
}
