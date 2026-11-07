import { File } from 'expo-file-system';
import { ImageManipulator } from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library';
import { Alert, Linking, Platform } from 'react-native';

import { asset } from '../testing/fixtures';
import {
  canSavePhotos,
  confirmAndSavePhoto,
  SAVE_CONFIRM_ACTION,
  SAVE_CONFIRM_MESSAGE,
  SAVE_CONFIRM_TITLE,
  savePhotoToLibrary,
  savePhotoUrl,
} from '../savePhoto';

jest.mock('@/api/config', () => ({ apiConfig: { graphqlUrl: 'https://api.example.com/graphql' } }));

const mockDeleted: string[] = [];
const mockCreated: string[] = [];
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
      mockCreated.push(this.uri);
    }
    delete() {
      mockDeleted.push(this.uri);
    }
    static downloadFileAsync = jest.fn(async (_url: string, dest: unknown) => dest);
  }
  return { File, Paths: { cache: { uri: 'file:///cache' } } };
});
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: jest.fn(),
  Asset: { create: jest.fn() },
}));

const download = File.downloadFileAsync as jest.Mock;
const manipulate = ImageManipulator.manipulate as jest.Mock;
const requestPermissions = MediaLibrary.requestPermissionsAsync as jest.Mock;
const create = MediaLibrary.Asset.create as jest.Mock;
const GRANTED = { granted: true, canAskAgain: true };
const flush = () => new Promise((r) => setImmediate(r));

let order: string[];
beforeEach(() => {
  jest.clearAllMocks();
  mockDeleted.length = 0;
  mockCreated.length = 0;
  order = [];
  requestPermissions.mockImplementation(async () => (order.push('permission'), GRANTED));
  download.mockImplementation(async (_u: string, dest: unknown) => (order.push('download'), dest));
  manipulate.mockImplementation(() => ({
    renderAsync: async () => ({
      saveAsync: async () => (order.push('convert'), { uri: 'file:///cache/converted.jpg', width: 1, height: 1 }),
    }),
  }));
  create.mockImplementation(async () => void order.push('save'));
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('savePhotoUrl', () => {
  it('prefers the full size, resolved against the API, and falls back to display', () => {
    expect(savePhotoUrl(asset())).toBe('https://api.example.com/media/a1/full?e=1&s=2');
    expect(savePhotoUrl(asset({ fullUrl: null }))).toBe('https://api.example.com/media/a1/display?e=1&s=2');
    expect(savePhotoUrl(asset({ fullUrl: null, displayUrl: null }))).toBeNull();
  });
});

describe('savePhotoToLibrary', () => {
  it('asks for add-only access, downloads the full size, converts to JPEG, saves, and cleans up', async () => {
    await expect(savePhotoToLibrary(asset())).resolves.toEqual({ status: 'saved' });
    expect(order).toEqual(['permission', 'download', 'convert', 'save']);
    expect(requestPermissions).toHaveBeenCalledWith(true, ['photo']);
    expect(download.mock.calls[0][0]).toBe('https://api.example.com/media/a1/full?e=1&s=2');
    expect(create).toHaveBeenCalledWith('file:///cache/converted.jpg');
    expect(mockDeleted).toEqual([expect.stringMatching(/save-a1-\d+\.webp$/), 'file:///cache/converted.jpg']);
  });

  it('stops without downloading when access is denied', async () => {
    requestPermissions.mockResolvedValue({ granted: false, canAskAgain: false });
    await expect(savePhotoToLibrary(asset())).resolves.toEqual({ status: 'denied', canAskAgain: false });
    expect(download).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('reports a failed download and cleans up', async () => {
    download.mockRejectedValue(new Error('403'));
    await expect(savePhotoToLibrary(asset())).rejects.toThrow('couldn’t be downloaded');
    expect(create).not.toHaveBeenCalled();
    expect(mockDeleted).toEqual([expect.stringMatching(/save-a1-\d+\.webp$/)]);
  });

  it('reports a failed conversion and removes the download', async () => {
    manipulate.mockImplementation(() => ({
      renderAsync: async () => {
        throw new Error('bad webp');
      },
    }));
    await expect(savePhotoToLibrary(asset())).rejects.toThrow('couldn’t be converted');
    expect(create).not.toHaveBeenCalled();
    expect(mockDeleted).toEqual([expect.stringMatching(/save-a1-\d+\.webp$/)]);
  });

  it('reports a failed save and removes both files', async () => {
    create.mockRejectedValue(new Error('nope'));
    await expect(savePhotoToLibrary(asset())).rejects.toThrow('couldn’t be saved');
    expect(mockDeleted).toEqual([expect.stringMatching(/save-a1-\d+\.webp$/), 'file:///cache/converted.jpg']);
  });

  it('refuses a photo with no URL', async () => {
    await expect(savePhotoToLibrary(asset({ fullUrl: null, displayUrl: null }))).rejects.toThrow('isn’t ready');
    expect(requestPermissions).not.toHaveBeenCalled();
  });
});

describe('confirmAndSavePhoto', () => {
  const alertMock = () => Alert.alert as jest.Mock;
  const pressConfirm = () => {
    const [title, message, buttons] = alertMock().mock.calls[0];
    expect(title).toBe('Save photo?');
    expect(message).toBe(
      'Only save this photo if you understand NSW SES and your unit’s rules and procedures for sharing photos. If in doubt, ask unit management.',
    );
    expect(title).toBe(SAVE_CONFIRM_TITLE);
    expect(message).toBe(SAVE_CONFIRM_MESSAGE);
    expect(buttons).toEqual([
      { text: 'Cancel', style: 'cancel' },
      { text: SAVE_CONFIRM_ACTION, style: 'default', onPress: expect.any(Function) },
    ]);
    expect(buttons[1].text).toBe('I understand, save');
    alertMock().mockClear();
    return buttons[1].onPress as () => void;
  };

  it('asks first, and does nothing until the member confirms', () => {
    confirmAndSavePhoto(asset());
    pressConfirm();
    expect(requestPermissions).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it('saves after confirming, reporting progress and success', async () => {
    const onSaving = jest.fn();
    confirmAndSavePhoto(asset(), onSaving);
    pressConfirm()();
    expect(onSaving).toHaveBeenCalledWith(true);
    await flush();
    expect(order).toEqual(['permission', 'download', 'convert', 'save']);
    expect(onSaving).toHaveBeenLastCalledWith(false);
    expect(alertMock()).toHaveBeenCalledWith('Photo saved', expect.any(String));
  });

  it('asks every time, remembering nothing', async () => {
    confirmAndSavePhoto(asset());
    pressConfirm()();
    await flush();
    confirmAndSavePhoto(asset());
    expect(alertMock()).toHaveBeenCalledWith('Save photo?', expect.any(String), expect.any(Array));
  });

  it('offers Settings when access is denied for good', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    requestPermissions.mockResolvedValue({ granted: false, canAskAgain: false });
    confirmAndSavePhoto(asset());
    pressConfirm()();
    await flush();
    const [title, , buttons] = alertMock().mock.calls[0];
    expect(title).toBe('Photo library is off');
    buttons[1].onPress();
    expect(openSettings).toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it('shows why a save failed and re-enables the button', async () => {
    download.mockRejectedValue(new Error('offline'));
    const onSaving = jest.fn();
    confirmAndSavePhoto(asset(), onSaving);
    pressConfirm()();
    await flush();
    expect(alertMock()).toHaveBeenCalledWith('Couldn’t save the photo', expect.stringContaining('downloaded'));
    expect(onSaving).toHaveBeenLastCalledWith(false);
  });
});

describe('canSavePhotos', () => {
  it('is off on the web', () => {
    const original = Platform.OS;
    Platform.OS = 'web';
    expect(canSavePhotos()).toBe(false);
    Platform.OS = 'ios';
    expect(canSavePhotos()).toBe(true);
    Platform.OS = original;
  });
});
