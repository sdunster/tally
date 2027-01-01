import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { fileSize, withFileBytes } from '@/uploads/bytes';
import { PhotoPermissionError, UploadError } from '@/uploads/errors';
import { inspectPhoto } from '@/uploads/inspect';
import { preparePhoto } from '@/uploads/prepare';

import type { ProblemMedia } from './types';

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
// iPhones shrink what they film to 720p. Android can't, so it gets less time to stay under the limit.
export const MAX_VIDEO_SECONDS = Platform.OS === 'ios' ? 60 : 40;

export type MediaSource = 'photo' | 'video' | 'library';

// MP4 or QuickTime by its first bytes, or null for anything else.
export function videoType(bytes: Uint8Array): 'video/mp4' | 'video/quicktime' | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length < 12 || text(4, 8) !== 'ftyp') return null;
  return text(8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
}

async function prepareVideo(asset: ImagePicker.ImagePickerAsset): Promise<ProblemMedia> {
  const contentType = await withFileBytes(asset.uri, async (source) => videoType(await source.read(0, 12)));
  if (!contentType) throw new UploadError('That kind of video can’t be added.', 'UNSUPPORTED_FORMAT');
  const byteSize = fileSize(asset.uri);
  if (byteSize > MAX_VIDEO_BYTES) {
    throw new UploadError('That video is too big. Try a shorter one: about half a minute is plenty.', 'TOO_LARGE');
  }
  return {
    key: Crypto.randomUUID(),
    uri: asset.uri,
    isVideo: true,
    contentType,
    byteSize,
    filename: asset.fileName || (contentType === 'video/mp4' ? 'video.mp4' : 'video.mov'),
    width: asset.width,
    height: asset.height,
  };
}

async function prepareImage(asset: ImagePicker.ImagePickerAsset): Promise<ProblemMedia> {
  const photo = await inspectPhoto({
    uri: asset.uri,
    source: 'library',
    filename: asset.fileName,
    width: asset.width,
    height: asset.height,
  });
  return { key: Crypto.randomUUID(), isVideo: false, ...(await preparePhoto(photo)) };
}

// Takes or picks photos and videos of a problem. Empty if they cancelled. Throws an
// UploadError fit to show.
export async function pickProblemMedia(source: MediaSource, limit: number): Promise<ProblemMedia[]> {
  if (source !== 'library') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new PhotoPermissionError('camera', permission.canAskAgain);
  }
  const mediaTypes: ImagePicker.MediaType[] =
    source === 'photo' ? ['images'] : source === 'video' ? ['videos'] : ['images', 'videos'];
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes,
    quality: 1,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    videoMaxDuration: MAX_VIDEO_SECONDS,
    // Deprecated by Apple, but the only way to shrink a video without another library.
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
  };
  const result =
    source === 'library'
      ? await ImagePicker.launchImageLibraryAsync({
          ...options,
          allowsMultipleSelection: limit > 1,
          selectionLimit: limit,
        })
      : await ImagePicker.launchCameraAsync(options);
  if (result.canceled) return [];
  const media: ProblemMedia[] = [];
  for (const asset of result.assets.slice(0, limit)) {
    media.push(await (asset.type === 'video' ? prepareVideo(asset) : prepareImage(asset)));
  }
  return media;
}
