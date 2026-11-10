import { asset, picked } from '@/photos/testing/fixtures';

import {
  addableAssets,
  assetIdsOf,
  blockingMessage,
  fromAssets,
  MAX_ATTACHED_PHOTOS,
  photosChanged,
  remainingSlots,
  type AttachmentItem,
} from '../logic';

const uploading = (key: string): AttachmentItem => ({
  key,
  asset: null,
  picked: picked(),
  progress: 0.5,
  error: null,
  retryable: false,
});

const failed = (key: string): AttachmentItem => ({ ...uploading(key), error: 'No network', retryable: true });

describe('attached photos', () => {
  it('saves only uploaded or chosen photos, in order', () => {
    const items = [...fromAssets([asset({ id: 'b' }), asset({ id: 'a' })]), uploading('u1')];
    expect(assetIdsOf(items)).toEqual(['b', 'a']);
    expect(remainingSlots(items)).toBe(MAX_ATTACHED_PHOTOS - 3);
  });

  it('never has room for more than ten', () => {
    const ten = fromAssets(Array.from({ length: 10 }, (_, i) => asset({ id: `a${i}` })));
    expect(remainingSlots(ten)).toBe(0);
    expect(addableAssets(ten, [asset({ id: 'new' })])).toEqual([]);
  });

  it('adds unit photos once, and only as many as fit', () => {
    const items = fromAssets(Array.from({ length: 8 }, (_, i) => asset({ id: `a${i}` })));
    const added = addableAssets(items, [
      asset({ id: 'a0' }),
      asset({ id: 'x' }),
      asset({ id: 'x' }),
      asset({ id: 'y' }),
      asset({ id: 'z' }),
    ]);
    expect(added.map((a) => a.id)).toEqual(['x', 'y']);
  });

  it('notices changes to the list, including its order', () => {
    const items = fromAssets([asset({ id: 'a' }), asset({ id: 'b' })]);
    expect(photosChanged(items, ['a', 'b'])).toBe(false);
    expect(photosChanged(items, ['b', 'a'])).toBe(true);
    expect(photosChanged(items, ['a'])).toBe(true);
    expect(photosChanged([], [])).toBe(false);
  });

  it('holds off saving while photos upload or after one failed', () => {
    const done = fromAssets([asset({ id: 'a' })]);
    expect(blockingMessage(done)).toBeNull();
    expect(blockingMessage([...done, uploading('u1')])).toMatch(/still uploading/);
    expect(blockingMessage([...done, failed('u1')])).toMatch(/didn’t upload/);
  });
});
