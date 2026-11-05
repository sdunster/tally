import { GraphQLRequestError } from '@/api/graphql';
import { MAX_ATTACHED_PHOTOS } from '@/attachments/logic';
import type { Asset } from '@/uploads/types';

import { mockStreamAsset } from './photos';
import { mockAsset } from './uploads';

// Photos attached to the mock tasks, equipment and pins, by the same rules as SESLogin (see
// its api/README.md "Attached photos"): up to 10 ready images, each once.

function find(id: string): Asset | undefined {
  return mockAsset(id) ?? mockStreamAsset(id);
}

// The attached assets, in order.
export function mockAttachedPhotos(ids: string[]): Asset[] {
  return ids.flatMap((id) => {
    const asset = find(id);
    return asset ? [asset] : [];
  });
}

// Checks `photoAssetIds` from a create or update; undefined leaves them as they are.
export function checkPhotoAssetIds(ids: string[] | undefined, current: string[]): string[] | undefined {
  if (!ids) return undefined;
  if (ids.length > MAX_ATTACHED_PHOTOS) {
    throw new GraphQLRequestError(`At most ${MAX_ATTACHED_PHOTOS} photos can be attached`, 'BAD_REQUEST');
  }
  if (new Set(ids).size !== ids.length)
    throw new GraphQLRequestError('The same photo is attached twice', 'BAD_REQUEST');
  if (ids.some((id) => !current.includes(id) && !find(id)?.ready)) {
    throw new GraphQLRequestError("That photo can't be attached. Try adding it again.", 'BAD_REQUEST');
  }
  return ids;
}
