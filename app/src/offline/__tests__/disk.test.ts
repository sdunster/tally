import { Platform } from 'react-native';

import { phoneDisk } from '../disk';

const mockSteps: string[] = [];
const mockFolders = new Set<string>();
jest.mock('expo', () => ({
  requireNativeModule: () => ({ exclude: (uri: string) => void mockSteps.push(`exclude ${uri}`) }),
}));
jest.mock('expo-file-system', () => {
  class Entry {
    uri: string;
    size = 5;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return mockFolders.has(this.uri);
    }
    create() {
      mockFolders.add(this.uri);
      mockSteps.push(`create ${this.uri}`);
    }
    delete() {
      mockFolders.delete(this.uri);
    }
    list() {
      return [{ name: 'a.pdf' }];
    }
    static downloadFileAsync = async (_url: string, to: Entry) => {
      mockSteps.push(`download ${to.uri}`);
      return to;
    };
  }
  return { File: Entry, Directory: Entry, Paths: { cache: 'file:///cache', document: 'file:///document' } };
});

const FOLDER = 'file:///document/offline';
const download = () => phoneDisk.download('https://x/a', 'a.pdf', new AbortController().signal);

describe('where downloads are kept', () => {
  beforeEach(() => {
    mockSteps.length = 0;
    mockFolders.clear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('keeps the folder out of backups before anything is in it, and again once it’s remade', async () => {
    expect(await download()).toBe(5);
    const steps = [`create ${FOLDER}`, `exclude ${FOLDER}`, `download ${FOLDER}/a.pdf`];
    expect(mockSteps).toEqual(steps);
    phoneDisk.clear();
    await download();
    expect(mockSteps).toEqual([...steps, ...steps]);
  });

  it('marks the folder again at each tidy-up, if there is one', () => {
    expect(phoneDisk.list()).toEqual([]);
    expect(mockSteps).toEqual([]);
    mockFolders.add(FOLDER);
    expect(phoneDisk.list()).toEqual(['a.pdf']);
    expect(mockSteps).toEqual([`exclude ${FOLDER}`]);
  });

  it('leaves it to the manifest on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await download();
    expect(mockSteps).toEqual([`create ${FOLDER}`, `download ${FOLDER}/a.pdf`]);
  });
});
