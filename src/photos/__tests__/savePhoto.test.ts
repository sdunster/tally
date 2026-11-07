import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import { ImageManipulator } from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library';
import { Alert, Linking, Platform } from 'react-native';

import { asset } from '../testing/fixtures';
import {
  canCopyPhotos,
  canSavePhotos,
  confirmAndCopyPhoto,
  confirmAndSavePhoto,
  COPY_CONFIRM_ACTION,
  COPY_CONFIRM_MESSAGE,
  COPY_CONFIRM_SKIP_ACTION,
  COPY_CONFIRM_TITLE,
  copyPhotoToClipboard,
  SAVE_CONFIRM_ACTION,
  SAVE_CONFIRM_MESSAGE,
  SAVE_CONFIRM_SKIP_ACTION,
  SAVE_CONFIRM_TITLE,
  savePhotoToLibrary,
  savePhotoUrl,
} from '../savePhoto';
import { forgetPhotoWarnings } from '../warnings';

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
jest.mock('expo-clipboard', () => ({ setImageAsync: jest.fn() }));
const mockStore = new Map<string, string>();
jest.mock('@/auth/storage', () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => void mockStore.set(key, value),
  deleteItem: async (key: string) => void mockStore.delete(key),
}));
jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: jest.fn(),
  Asset: { create: jest.fn() },
}));

const download = File.downloadFileAsync as jest.Mock;
const manipulate = ImageManipulator.manipulate as jest.Mock;
const requestPermissions = MediaLibrary.requestPermissionsAsync as jest.Mock;
const create = MediaLibrary.Asset.create as jest.Mock;
const setImage = Clipboard.setImageAsync as jest.Mock;
const GRANTED = { granted: true, canAskAgain: true };
const flush = () => new Promise((r) => setImmediate(r));

let order: string[];
beforeEach(() => {
  jest.clearAllMocks();
  mockDeleted.length = 0;
  mockCreated.length = 0;
  mockStore.clear();
  order = [];
  requestPermissions.mockImplementation(async () => (order.push('permission'), GRANTED));
  download.mockImplementation(async (_u: string, dest: unknown) => (order.push('download'), dest));
  manipulate.mockImplementation(() => ({
    renderAsync: async () => ({
      saveAsync: async (opts: { base64?: boolean }) => (
        order.push('convert'),
        { uri: 'file:///cache/converted.jpg', width: 1, height: 1, base64: opts.base64 ? 'SlBFRw==' : undefined }
      ),
    }),
  }));
  create.mockImplementation(async () => void order.push('save'));
  setImage.mockImplementation(async () => void order.push('copy'));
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

const alertMock = () => Alert.alert as jest.Mock;

// The warning's buttons, in order: the action, the action with "don't ask me again", Cancel.
function warningButtons(title: string, message: string, action: string, skipAction: string) {
  const [shownTitle, shownMessage, buttons] = alertMock().mock.calls[0];
  expect(shownTitle).toBe(title);
  expect(shownMessage).toBe(message);
  expect(buttons).toEqual([
    { text: action, style: 'default', onPress: expect.any(Function) },
    { text: skipAction, style: 'default', onPress: expect.any(Function) },
    { text: 'Cancel', style: 'cancel' },
  ]);
  alertMock().mockClear();
  return { confirm: buttons[0].onPress as () => void, skip: buttons[1].onPress as () => void };
}

describe('confirmAndSavePhoto', () => {
  const pressConfirm = () => {
    const [title, message] = alertMock().mock.calls[0];
    expect(title).toBe('Save photo?');
    expect(message).toBe(
      'Only save this photo if you understand NSW SES and your unit’s rules and procedures for sharing photos. If in doubt, ask unit management.',
    );
    expect(SAVE_CONFIRM_ACTION).toBe('I understand, save');
    expect(SAVE_CONFIRM_SKIP_ACTION).toBe('Save, don’t ask me again');
    return warningButtons(SAVE_CONFIRM_TITLE, SAVE_CONFIRM_MESSAGE, SAVE_CONFIRM_ACTION, SAVE_CONFIRM_SKIP_ACTION);
  };

  it('asks first, and does nothing until the member confirms', async () => {
    await confirmAndSavePhoto(asset());
    pressConfirm();
    expect(requestPermissions).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it('saves after confirming, reporting progress and success', async () => {
    const onSaving = jest.fn();
    await confirmAndSavePhoto(asset(), onSaving);
    pressConfirm().confirm();
    expect(onSaving).toHaveBeenCalledWith(true);
    await flush();
    expect(order).toEqual(['permission', 'download', 'convert', 'save']);
    expect(onSaving).toHaveBeenLastCalledWith(false);
    expect(alertMock()).toHaveBeenCalledWith('Photo saved', expect.any(String));
  });

  it('asks every time when confirmed', async () => {
    await confirmAndSavePhoto(asset());
    pressConfirm().confirm();
    await flush();
    alertMock().mockClear();
    await confirmAndSavePhoto(asset());
    expect(alertMock()).toHaveBeenCalledWith('Save photo?', expect.any(String), expect.any(Array));
  });

  it('saves and stops asking after "don’t ask me again", until the warnings are forgotten', async () => {
    await confirmAndSavePhoto(asset());
    pressConfirm().skip();
    await flush();
    expect(order).toEqual(['permission', 'download', 'convert', 'save']);
    alertMock().mockClear();
    order = [];

    await confirmAndSavePhoto(asset());
    await flush();
    expect(alertMock()).not.toHaveBeenCalledWith('Save photo?', expect.anything(), expect.anything());
    expect(order).toEqual(['permission', 'download', 'convert', 'save']);

    // Copying still asks: each warning is remembered separately.
    alertMock().mockClear();
    await confirmAndCopyPhoto(asset());
    expect(alertMock()).toHaveBeenCalledWith('Copy photo?', expect.any(String), expect.any(Array));

    await forgetPhotoWarnings();
    alertMock().mockClear();
    await confirmAndSavePhoto(asset());
    expect(alertMock()).toHaveBeenCalledWith('Save photo?', expect.any(String), expect.any(Array));
  });

  it('offers Settings when access is denied for good', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    requestPermissions.mockResolvedValue({ granted: false, canAskAgain: false });
    await confirmAndSavePhoto(asset());
    pressConfirm().confirm();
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
    await confirmAndSavePhoto(asset(), onSaving);
    pressConfirm().confirm();
    await flush();
    expect(alertMock()).toHaveBeenCalledWith('Couldn’t save the photo', expect.stringContaining('downloaded'));
    expect(onSaving).toHaveBeenLastCalledWith(false);
  });
});

describe('copyPhotoToClipboard', () => {
  it('downloads the full size, converts to JPEG with its data, copies it, and cleans up', async () => {
    await copyPhotoToClipboard(asset());
    expect(order).toEqual(['download', 'convert', 'copy']);
    expect(requestPermissions).not.toHaveBeenCalled();
    expect(download.mock.calls[0][0]).toBe('https://api.example.com/media/a1/full?e=1&s=2');
    expect(setImage).toHaveBeenCalledWith('SlBFRw==');
    expect(mockDeleted).toEqual([expect.stringMatching(/copy-a1-\d+\.webp$/), 'file:///cache/converted.jpg']);
  });

  it('reports a failed conversion', async () => {
    manipulate.mockImplementation(() => ({
      renderAsync: async () => {
        throw new Error('bad webp');
      },
    }));
    await expect(copyPhotoToClipboard(asset())).rejects.toThrow('couldn’t be converted to copy it');
    expect(setImage).not.toHaveBeenCalled();
  });

  it('reports a failed copy and removes both files', async () => {
    setImage.mockRejectedValue(new Error('nope'));
    await expect(copyPhotoToClipboard(asset())).rejects.toThrow('couldn’t be copied');
    expect(mockDeleted).toEqual([expect.stringMatching(/copy-a1-\d+\.webp$/), 'file:///cache/converted.jpg']);
  });

  it('refuses a photo with no URL', async () => {
    await expect(copyPhotoToClipboard(asset({ fullUrl: null, displayUrl: null }))).rejects.toThrow(
      'isn’t ready to copy',
    );
    expect(download).not.toHaveBeenCalled();
  });
});

describe('confirmAndCopyPhoto', () => {
  const pressConfirm = () => {
    const [title, message] = alertMock().mock.calls[0];
    expect(title).toBe('Copy photo?');
    expect(message).toBe(
      'Only copy this photo if you understand NSW SES and your unit’s rules and procedures for sharing photos. If in doubt, ask unit management.',
    );
    expect(COPY_CONFIRM_ACTION).toBe('I understand, copy');
    expect(COPY_CONFIRM_SKIP_ACTION).toBe('Copy, don’t ask me again');
    return warningButtons(COPY_CONFIRM_TITLE, COPY_CONFIRM_MESSAGE, COPY_CONFIRM_ACTION, COPY_CONFIRM_SKIP_ACTION);
  };

  it('asks first, and does nothing until the member confirms', async () => {
    await confirmAndCopyPhoto(asset());
    pressConfirm();
    expect(download).not.toHaveBeenCalled();
  });

  it('copies after confirming, reporting progress and success', async () => {
    const onCopying = jest.fn();
    await confirmAndCopyPhoto(asset(), onCopying);
    pressConfirm().confirm();
    expect(onCopying).toHaveBeenCalledWith(true);
    await flush();
    expect(order).toEqual(['download', 'convert', 'copy']);
    expect(onCopying).toHaveBeenLastCalledWith(false);
    expect(alertMock()).toHaveBeenCalledWith('Photo copied', expect.any(String));
  });

  it('copies and stops asking after "don’t ask me again", leaving saving to ask', async () => {
    await confirmAndCopyPhoto(asset());
    pressConfirm().skip();
    await flush();
    expect(order).toEqual(['download', 'convert', 'copy']);
    alertMock().mockClear();
    order = [];

    await confirmAndCopyPhoto(asset());
    await flush();
    expect(alertMock()).not.toHaveBeenCalledWith('Copy photo?', expect.anything(), expect.anything());
    expect(order).toEqual(['download', 'convert', 'copy']);

    alertMock().mockClear();
    await confirmAndSavePhoto(asset());
    expect(alertMock()).toHaveBeenCalledWith('Save photo?', expect.any(String), expect.any(Array));
  });

  it('shows why a copy failed and re-enables the button', async () => {
    download.mockRejectedValue(new Error('offline'));
    const onCopying = jest.fn();
    await confirmAndCopyPhoto(asset(), onCopying);
    pressConfirm().confirm();
    await flush();
    expect(alertMock()).toHaveBeenCalledWith('Couldn’t copy the photo', expect.stringContaining('downloaded'));
    expect(onCopying).toHaveBeenLastCalledWith(false);
  });
});

describe('canSavePhotos', () => {
  it('is off on the web', () => {
    const original = Platform.OS;
    Platform.OS = 'web';
    expect(canSavePhotos()).toBe(false);
    expect(canCopyPhotos()).toBe(false);
    Platform.OS = 'ios';
    expect(canSavePhotos()).toBe(true);
    expect(canCopyPhotos()).toBe(true);
    Platform.OS = original;
  });
});
