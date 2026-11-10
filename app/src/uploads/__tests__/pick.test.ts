import * as Clipboard from 'expo-clipboard';

import { inspectPhoto } from '../inspect';
import { pickPhotos } from '../pick';

const mockWrite = jest.fn();
jest.mock('expo-clipboard', () => ({ getImageAsync: jest.fn() }));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: class {
    uri: string;
    write = mockWrite;
    constructor(directory: string, name: string) {
      this.uri = `${directory}/${name}`;
    }
  },
}));
jest.mock('../inspect', () => ({ inspectPhoto: jest.fn(async (item) => item) }));

const getImage = Clipboard.getImageAsync as jest.Mock;

describe('pickPhotos from the clipboard', () => {
  beforeEach(() => jest.clearAllMocks());

  it('saves the image to a file without the data prefix and inspects that', async () => {
    getImage.mockResolvedValue({ data: 'data:image/jpeg;base64,QUJD', size: { width: 100, height: 50 } });

    const [photo] = await pickPhotos('clipboard');

    expect(mockWrite).toHaveBeenCalledWith('QUJD', { encoding: 'base64' });
    expect(inspectPhoto).toHaveBeenCalledTimes(1);
    expect(photo).toMatchObject({
      source: 'clipboard',
      uri: expect.stringMatching(/^file:\/\/\/cache\/clipboard-\d+\.jpg$/),
    });
    expect(photo).not.toHaveProperty('width');
  });

  it('returns nothing when there is no image or the paste was refused', async () => {
    getImage.mockResolvedValue(null);

    await expect(pickPhotos('clipboard')).resolves.toEqual([]);
    expect(mockWrite).not.toHaveBeenCalled();
  });
});
