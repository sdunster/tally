import { GraphQLRequestError } from '@/api/graphql';
import type { Asset, AssetUpload, UploadsApi } from '@/uploads/types';

// A stand-in for SESLogin's asset upload API, used with EXPO_PUBLIC_MOCK_AUTH=1. Nothing
// goes over the network: the "uploaded" file is the local file, and the asset's URLs are
// its local uri. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

let nextId = 1;
const delay = (ms = 200) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const now = () => Math.floor(Date.now() / 1000);

const assets = new Map<string, Asset>();
const localUris = new Map<string, string>();

export const mockUploadsApi: UploadsApi = {
  async createAssetUpload(input) {
    await delay();
    const id = `mock-asset-${nextId++}`;
    const asset: Asset = {
      id,
      kind: 'image',
      contentType: input.contentType,
      byteSize: input.byteSize,
      width: input.width ?? null,
      height: input.height ?? null,
      takenAt: input.takenAt ?? null,
      createdAt: now(),
      createdBy: ME,
      ready: false,
      thumbUrl: null,
      displayUrl: null,
      fullUrl: null,
    };
    assets.set(id, asset);
    const upload: AssetUpload = {
      asset,
      uploadUrl: '/dev/storage/upload',
      fields: [
        { name: 'key', value: `pending/${id}` },
        { name: 'Content-Type', value: input.contentType },
      ],
      expiresAt: now() + 900,
    };
    return upload;
  },

  async postUpload(upload, file, options) {
    for (const step of [0.25, 0.5, 0.75, 1]) {
      await delay(80);
      options?.onProgress?.(step);
    }
    localUris.set(upload.asset.id, file.uri);
  },

  async completeAssetUpload(id) {
    await delay();
    const asset = assets.get(id);
    const uri = localUris.get(id);
    if (!asset || !uri) throw new GraphQLRequestError("The upload hasn't arrived", 'BAD_REQUEST');
    const ready: Asset = { ...asset, ready: true, thumbUrl: uri, displayUrl: uri, fullUrl: uri };
    assets.set(id, ready);
    return ready;
  },
};

// The mock asset with this ID, for the mock Photos API to build on.
export function mockAsset(id: string): Asset | undefined {
  return assets.get(id);
}
