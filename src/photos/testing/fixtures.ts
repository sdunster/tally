import type { Asset, PickedPhoto } from '@/uploads/types';

import type { Photo } from '../types';

export const asset = (over: Partial<Asset> = {}): Asset => ({
  id: 'a1',
  kind: 'image',
  contentType: 'image/jpeg',
  byteSize: 1000,
  width: 400,
  height: 300,
  takenAt: null,
  createdAt: 1,
  createdBy: 'p1',
  ready: true,
  thumbUrl: '/media/a1/thumb?e=1&s=2',
  displayUrl: '/media/a1/display?e=1&s=2',
  fullUrl: '/media/a1/full?e=1&s=2',
  ...over,
});

export const photo = (id: string, sortTime: number, over: Partial<Photo> = {}): Photo => ({
  id,
  locationId: 'kiama',
  asset: asset({ id: `asset-${id}`, thumbUrl: `/media/asset-${id}/thumb?e=1&s=2` }),
  takenAt: null,
  sortTime,
  createdAt: sortTime,
  createdBy: 'p1',
  expiresAt: sortTime + 30 * 86400,
  ...over,
});

export const picked = (over: Partial<PickedPhoto> = {}): PickedPhoto => ({
  uri: 'file:///cache/IMG_1.jpg',
  mimeType: 'image/jpeg',
  width: 400,
  height: 300,
  byteSize: 1000,
  filename: 'IMG_1.jpg',
  metadata: {},
  source: 'library',
  ...over,
});

// A local time, as Unix seconds (the tests don't depend on the machine's time zone).
export const local = (y: number, m: number, d: number, h = 12, min = 0) =>
  Math.floor(new Date(y, m - 1, d, h, min).getTime() / 1000);
