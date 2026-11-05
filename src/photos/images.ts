import type { Asset } from '@/uploads/types';
import { resolveApiUrl } from '@/uploads/url';

import type { Photo } from './types';

// The source of an image's thumbnail. The URL carries a signature that changes daily, so
// the cache is keyed on the asset instead.
export function assetThumbSource(asset: Asset) {
  const uri = resolveApiUrl(asset.thumbUrl);
  return uri ? { uri, cacheKey: `${asset.id}:thumb` } : null;
}

// The source of a photo's grid thumbnail.
export function thumbSource(photo: Photo) {
  return assetThumbSource(photo.asset);
}
