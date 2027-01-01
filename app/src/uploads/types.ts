// Mirrors the API's asset upload GraphQL types. Timestamps are
// Unix seconds. URLs may be relative to the API origin; pass them through `resolveApiUrl`.

export type ImageVariant = 'THUMB' | 'DISPLAY' | 'FULL';

export type Asset = {
  id: string;
  kind: string;
  contentType: string;
  byteSize: number;
  width: number | null;
  height: number | null;
  takenAt: number | null;
  createdAt: number;
  createdBy: string | null;
  ready: boolean;
  // `Asset.url(variant:)`, one alias per variant (see ASSET_FIELDS). Null until ready.
  thumbUrl: string | null;
  displayUrl: string | null;
  fullUrl: string | null;
};

export type UploadField = { name: string; value: string };

export type AssetUpload = {
  asset: Asset;
  // Where to POST the file. May be relative to the API origin.
  uploadUrl: string;
  // Form fields to send in order, then the file part named `file` last.
  fields: UploadField[];
  expiresAt: number;
};

// What sending the file needs of one.
export type UploadTarget = Pick<AssetUpload, 'uploadUrl' | 'fields'> & { asset: Pick<Asset, 'id'> };

export type CreateAssetUploadInput = {
  locationId: string;
  contentType: string;
  byteSize: number;
  filename?: string;
  width?: number;
  height?: number;
  takenAt?: number;
  cameraMake?: string;
  cameraModel?: string;
};

// A file part in React Native's FormData style.
export type UploadFile = { uri: string; name: string; type: string };

export type PostUploadOptions = {
  // Called with 0..1 as the file goes up.
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
};

export type UploadsApi = {
  createAssetUpload(input: CreateAssetUploadInput): Promise<AssetUpload>;
  // POSTs the file to the presigned `uploadUrl` with its `fields`. Resolves on any 2xx.
  postUpload(upload: UploadTarget, file: UploadFile, options?: PostUploadOptions): Promise<void>;
  completeAssetUpload(id: string): Promise<Asset>;
};

// What we read from the original file, before any conversion. GPS is never read.
export type PhotoMetadata = {
  // Unix seconds, when the photo was taken.
  takenAt?: number;
  cameraMake?: string;
  cameraModel?: string;
};

export type PhotoSource = 'camera' | 'library' | 'files' | 'clipboard';

export type PhotoMimeType = 'image/jpeg' | 'image/heic' | 'image/webp';

// A photo the member picked, validated as JPEG, HEIC or WebP by its first bytes.
export type PickedPhoto = {
  // The original file.
  uri: string;
  // As sniffed from the bytes (HEIC and HEIF are both reported as image/heic).
  mimeType: PhotoMimeType;
  width: number;
  height: number;
  byteSize: number;
  filename: string;
  metadata: PhotoMetadata;
  source: PhotoSource;
};

// The file that is actually uploaded: JPEG or WebP.
export type PreparedPhoto = {
  uri: string;
  contentType: 'image/jpeg' | 'image/webp';
  byteSize: number;
  width: number;
  height: number;
  filename: string;
};

// The exif values we use, however they were read. Dates are "YYYY:MM:DD HH:MM:SS".
export type RawExif = {
  dateTimeOriginal?: string;
  dateTimeDigitized?: string;
  dateTime?: string;
  // "+10:00" style.
  offsetTime?: string;
  offsetTimeOriginal?: string;
  offsetTimeDigitized?: string;
  make?: string;
  model?: string;
};
