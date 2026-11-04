import type { PhotoSource } from './types';

export type UploadErrorCode =
  | 'PERMISSION_DENIED'
  | 'UNSUPPORTED_FORMAT'
  | 'TOO_LARGE'
  | 'UNREADABLE'
  | 'RATE_LIMITED'
  | 'NETWORK'
  | 'HTTP'
  | 'ABORTED';

// Every error this library throws on purpose. `message` is friendly enough to show as is.
export class UploadError extends Error {
  constructor(
    message: string,
    readonly code: UploadErrorCode,
  ) {
    super(message);
    this.name = 'UploadError';
  }
}

// The member refused camera access (or it is blocked). `canAskAgain` false means only the
// system Settings app can change it.
export class PhotoPermissionError extends UploadError {
  constructor(
    readonly source: PhotoSource,
    readonly canAskAgain: boolean,
  ) {
    super(
      canAskAgain
        ? 'Tally needs access to your camera to take photos.'
        : 'Camera access is turned off for Tally. You can turn it on in Settings.',
      'PERMISSION_DENIED',
    );
    this.name = 'PhotoPermissionError';
  }
}

export const UNSUPPORTED_FORMAT_MESSAGE = 'Only JPEG, HEIC and WebP photos can be added';

export class UnsupportedFormatError extends UploadError {
  constructor(readonly filename?: string) {
    super(UNSUPPORTED_FORMAT_MESSAGE, 'UNSUPPORTED_FORMAT');
    this.name = 'UnsupportedFormatError';
  }
}

export class PhotoTooLargeError extends UploadError {
  constructor(
    readonly byteSize: number,
    readonly maxBytes: number,
  ) {
    super('That photo is too large. Photos can be up to 30 MB.', 'TOO_LARGE');
    this.name = 'PhotoTooLargeError';
  }
}

// The photo's file could not be read or converted.
export class PhotoUnreadableError extends UploadError {
  constructor(message = 'That photo could not be read.') {
    super(message, 'UNREADABLE');
    this.name = 'PhotoUnreadableError';
  }
}

// SESLogin's RATE_LIMITED: `message` is the server's, to show verbatim.
export class UploadRateLimitedError extends UploadError {
  constructor(message: string) {
    super(message, 'RATE_LIMITED');
    this.name = 'UploadRateLimitedError';
  }
}

// The connection failed before the server answered.
export class UploadNetworkError extends UploadError {
  constructor() {
    super('The upload failed. Check your connection and try again.', 'NETWORK');
    this.name = 'UploadNetworkError';
  }
}

// The upload endpoint answered with a non-2xx status.
export class UploadHttpError extends UploadError {
  constructor(
    readonly status: number,
    readonly body?: string,
  ) {
    super(`The upload failed (HTTP ${status}).`, 'HTTP');
    this.name = 'UploadHttpError';
  }
}

export class UploadAbortedError extends UploadError {
  constructor() {
    super('The upload was cancelled.', 'ABORTED');
    this.name = 'UploadAbortedError';
  }
}
