import { GraphQLRequestError } from '@/api/graphql';

import { createUploadsApi, postMultipart } from '../api';
import {
  PhotoTooLargeError,
  UploadAbortedError,
  UploadHttpError,
  UploadNetworkError,
  UploadRateLimitedError,
} from '../errors';
import { MAX_UPLOAD_BYTES } from '../prepare';
import type { Asset, AssetUpload, PickedPhoto, UploadsApi } from '../types';
import { uploadPhoto } from '../upload';
import { resolveApiUrl } from '../url';

jest.mock('@/api/config', () => ({ apiConfig: { graphqlUrl: 'https://api.example.com/graphql' } }));
jest.mock('expo-file-system', () => ({ File: class {}, FileMode: { ReadOnly: 'r' } }));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { JPEG: 'jpeg' },
}));

const asset = (over: Partial<Asset> = {}): Asset => ({
  id: 'a1',
  kind: 'image',
  contentType: 'image/jpeg',
  byteSize: 1000,
  width: 400,
  height: 300,
  takenAt: null,
  createdAt: 1,
  createdBy: 'p1',
  ready: false,
  thumbUrl: null,
  displayUrl: null,
  fullUrl: null,
  ...over,
});

const photo = (over: Partial<PickedPhoto> = {}): PickedPhoto => ({
  uri: 'file:///cache/IMG_1.jpg',
  mimeType: 'image/jpeg',
  width: 400,
  height: 300,
  byteSize: 1000,
  filename: 'IMG_1.jpg',
  metadata: { takenAt: 1_700_000_000, cameraMake: 'Apple', cameraModel: 'iPhone' },
  source: 'library',
  ...over,
});

const upload: AssetUpload = {
  asset: asset(),
  uploadUrl: '/dev/storage/upload',
  fields: [
    { name: 'key', value: 'pending/a1' },
    { name: 'Content-Type', value: 'image/jpeg' },
    { name: 'policy', value: 'p' },
  ],
  expiresAt: 2,
};

describe('resolveApiUrl', () => {
  it('resolves relative URLs against the API origin and leaves absolute ones', () => {
    expect(resolveApiUrl('/media/a1/thumb?e=1&s=2')).toBe('https://api.example.com/media/a1/thumb?e=1&s=2');
    expect(resolveApiUrl('media/a1')).toBe('https://api.example.com/media/a1');
    expect(resolveApiUrl('https://bucket.s3.amazonaws.com/')).toBe('https://bucket.s3.amazonaws.com/');
    expect(resolveApiUrl(null)).toBeNull();
  });
});

describe('uploadPhoto', () => {
  const fakeApi = (over: Partial<UploadsApi> = {}): jest.Mocked<UploadsApi> =>
    ({
      createAssetUpload: jest.fn(async () => upload),
      postUpload: jest.fn(async () => undefined),
      completeAssetUpload: jest.fn(async () => asset({ ready: true })),
      ...over,
    }) as jest.Mocked<UploadsApi>;
  const options = { retryDelaysMs: [0, 0] };

  it('creates, posts and completes, sending the original metadata', async () => {
    const api = fakeApi();
    const result = await uploadPhoto(api, 'loc1', photo(), options);
    expect(result.ready).toBe(true);
    expect(api.createAssetUpload).toHaveBeenCalledWith({
      locationId: 'loc1',
      contentType: 'image/jpeg',
      byteSize: 1000,
      filename: 'IMG_1.jpg',
      width: 400,
      height: 300,
      takenAt: 1_700_000_000,
      cameraMake: 'Apple',
      cameraModel: 'iPhone',
    });
    expect(api.postUpload).toHaveBeenCalledWith(
      upload,
      { uri: 'file:///cache/IMG_1.jpg', name: 'IMG_1.jpg', type: 'image/jpeg' },
      expect.any(Object),
    );
    expect(api.completeAssetUpload).toHaveBeenCalledWith('a1');
  });

  it('omits metadata it does not have', async () => {
    const api = fakeApi();
    // Unknown size: the image-size lookup fails (the native module is a bare mock) and is ignored.
    await uploadPhoto(api, 'loc1', photo({ metadata: {}, width: 0, height: 0 }), options);
    const input = api.createAssetUpload.mock.calls[0][0];
    expect(Object.keys(input).sort()).toEqual(['byteSize', 'contentType', 'filename', 'locationId']);
  });

  it('refuses a photo over 30 MiB before asking the server for anything', async () => {
    const api = fakeApi();
    await expect(uploadPhoto(api, 'loc1', photo({ byteSize: MAX_UPLOAD_BYTES + 1 }), options)).rejects.toBeInstanceOf(
      PhotoTooLargeError,
    );
    expect(api.createAssetUpload).not.toHaveBeenCalled();
    await expect(uploadPhoto(fakeApi(), 'loc1', photo({ byteSize: MAX_UPLOAD_BYTES }), options)).resolves.toBeDefined();
  });

  it('retries the POST on network errors and 5xx, up to three attempts', async () => {
    const postUpload = jest
      .fn()
      .mockRejectedValueOnce(new UploadNetworkError())
      .mockRejectedValueOnce(new UploadHttpError(503))
      .mockResolvedValueOnce(undefined);
    await uploadPhoto(fakeApi({ postUpload }), 'loc1', photo(), options);
    expect(postUpload).toHaveBeenCalledTimes(3);

    const always = jest.fn().mockRejectedValue(new UploadHttpError(500));
    await expect(uploadPhoto(fakeApi({ postUpload: always }), 'loc1', photo(), options)).rejects.toBeInstanceOf(
      UploadHttpError,
    );
    expect(always).toHaveBeenCalledTimes(3);
  });

  it('never retries a 4xx POST', async () => {
    const postUpload = jest.fn().mockRejectedValue(new UploadHttpError(403));
    const api = fakeApi({ postUpload });
    await expect(uploadPhoto(api, 'loc1', photo(), options)).rejects.toMatchObject({ status: 403 });
    expect(postUpload).toHaveBeenCalledTimes(1);
    expect(api.completeAssetUpload).not.toHaveBeenCalled();
  });

  it('retries complete on network/5xx but not on BAD_REQUEST, FORBIDDEN or RATE_LIMITED', async () => {
    const flaky = jest
      .fn()
      .mockRejectedValueOnce(new GraphQLRequestError('SESLogin request failed (HTTP 502)'))
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(asset({ ready: true }));
    await expect(uploadPhoto(fakeApi({ completeAssetUpload: flaky }), 'loc1', photo(), options)).resolves.toBeDefined();
    expect(flaky).toHaveBeenCalledTimes(3);

    for (const code of ['BAD_REQUEST', 'FORBIDDEN', 'RATE_LIMITED']) {
      const complete = jest.fn().mockRejectedValue(new GraphQLRequestError('nope', code));
      await expect(uploadPhoto(fakeApi({ completeAssetUpload: complete }), 'loc1', photo(), options)).rejects.toThrow(
        'nope',
      );
      expect(complete).toHaveBeenCalledTimes(1);
    }
  });

  it('does not retry createAssetUpload', async () => {
    const createAssetUpload = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    await expect(uploadPhoto(fakeApi({ createAssetUpload }), 'loc1', photo(), options)).rejects.toBeInstanceOf(
      TypeError,
    );
    expect(createAssetUpload).toHaveBeenCalledTimes(1);
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const api = fakeApi();
    await expect(uploadPhoto(api, 'loc1', photo(), { ...options, signal: controller.signal })).rejects.toBeInstanceOf(
      UploadAbortedError,
    );
    expect(api.createAssetUpload).not.toHaveBeenCalled();
  });
});

describe('createUploadsApi', () => {
  it('maps a RATE_LIMITED GraphQL error to a typed error with the server message', async () => {
    const request = jest
      .fn()
      .mockRejectedValue(new GraphQLRequestError("You've uploaded the most files allowed today", 'RATE_LIMITED'));
    const api = createUploadsApi(request);
    const error = await api
      .createAssetUpload({ locationId: 'l', contentType: 'image/jpeg', byteSize: 1 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UploadRateLimitedError);
    expect((error as Error).message).toBe("You've uploaded the most files allowed today");
  });

  it('sends the contract mutations', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({ createAssetUpload: upload })
      .mockResolvedValueOnce({
        completeAssetUpload: asset({ ready: true }),
      });
    const api = createUploadsApi(request);
    await api.createAssetUpload({ locationId: 'l', contentType: 'image/jpeg', byteSize: 1 });
    await api.completeAssetUpload('a1');
    expect(request.mock.calls[0][0]).toContain('createAssetUpload(input: $input)');
    expect(request.mock.calls[0][0]).toContain('fields { name value }');
    expect(request.mock.calls[0][1]).toEqual({ input: { locationId: 'l', contentType: 'image/jpeg', byteSize: 1 } });
    expect(request.mock.calls[1][0]).toContain('completeAssetUpload(id: $id)');
    expect(request.mock.calls[1][0]).toContain('thumbUrl: url(variant: THUMB)');
    expect(request.mock.calls[1][1]).toEqual({ id: 'a1' });
  });
});

describe('postMultipart', () => {
  type Handler = (() => void) | null;
  class FakeXhr {
    static last: FakeXhr;
    method = '';
    url = '';
    status = 204;
    responseText = '';
    body: unknown;
    onload: Handler = null;
    onerror: Handler = null;
    ontimeout: Handler = null;
    onabort: Handler = null;
    upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
      onprogress: null,
    };
    constructor() {
      FakeXhr.last = this;
    }
    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }
    send(body: unknown) {
      this.body = body;
    }
    abort() {
      this.onabort?.();
    }
  }
  // Records appended entries in order, as React Native's FormData does.
  class FakeFormData {
    entries: [string, unknown][] = [];
    append(name: string, value: unknown) {
      this.entries.push([name, value]);
    }
  }
  const globals = global as unknown as { XMLHttpRequest: unknown; FormData: unknown };
  const original = { xhr: globals.XMLHttpRequest, form: globals.FormData };
  beforeEach(() => {
    globals.XMLHttpRequest = FakeXhr;
    globals.FormData = FakeFormData;
  });
  afterEach(() => {
    globals.XMLHttpRequest = original.xhr;
    globals.FormData = original.form;
  });

  const file = { uri: 'file:///cache/IMG_1.jpg', name: 'IMG_1.jpg', type: 'image/jpeg' };

  it('posts the fields in order and the file last, to the resolved URL', async () => {
    const onProgress = jest.fn();
    const done = postMultipart(upload, file, { onProgress });
    const xhr = FakeXhr.last;
    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe('https://api.example.com/dev/storage/upload');
    const entries = (xhr.body as FakeFormData).entries;
    expect(entries.map(([name]) => name)).toEqual(['key', 'Content-Type', 'policy', 'file']);
    expect(entries[0][1]).toBe('pending/a1');
    expect(entries[3][1]).toEqual(file);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
    expect(onProgress).toHaveBeenCalledWith(0.5);
    xhr.onload?.();
    await expect(done).resolves.toBeUndefined();
  });

  it('keeps an absolute upload URL, and treats any 2xx as success', async () => {
    const done = postMultipart({ ...upload, uploadUrl: 'https://b.s3.ap-southeast-2.amazonaws.com/' }, file);
    FakeXhr.last.status = 201;
    FakeXhr.last.onload?.();
    await done;
    expect(FakeXhr.last.url).toBe('https://b.s3.ap-southeast-2.amazonaws.com/');
  });

  it('maps failures to typed errors', async () => {
    let done = postMultipart(upload, file);
    FakeXhr.last.status = 403;
    FakeXhr.last.onload?.();
    await expect(done).rejects.toMatchObject({ code: 'HTTP', status: 403 });

    done = postMultipart(upload, file);
    FakeXhr.last.onerror?.();
    await expect(done).rejects.toBeInstanceOf(UploadNetworkError);

    const controller = new AbortController();
    done = postMultipart(upload, file, { signal: controller.signal });
    controller.abort();
    await expect(done).rejects.toBeInstanceOf(UploadAbortedError);
  });
});
