import { File } from 'expo-file-system';

import { openPdf } from '../files';
import type { Document, DocumentsApi } from '../types';

jest.mock('@/uploads', () => ({
  resolveApiUrl: (url: string) => (url.startsWith('/') ? `https://api.example.com${url}` : url),
}));
jest.mock('expo-document-picker', () => ({}));
const mockOnDisk = new Set<string>();
const mockCopied: [string, string][] = [];
jest.mock('expo-file-system', () => {
  class Entry {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return mockOnDisk.has(this.uri);
    }
    create() {}
    async copy(to: { uri: string }) {
      mockCopied.push([this.uri, to.uri]);
    }
    static downloadFileAsync = jest.fn(async () => {});
    static preview = jest.fn(async () => {});
  }
  return { File: Entry, Directory: Entry, Paths: { cache: 'file:///cache', document: 'file:///document' } };
});

const document = { id: 'd1', version: 2, title: 'Plan', file: { fileName: 'A/B plan.pdf', byteSize: 5 } } as Document;
const CACHED = 'file:///cache/documents/d1-2-A_B plan.pdf';
const download = jest.fn(async () => ({ url: '/files/d1', fileName: '', expiresAt: 0 }));
const api = { download } as unknown as DocumentsApi;

describe('openPdf', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOnDisk.clear();
    mockCopied.length = 0;
  });
  afterEach(() => {
    expect(File.preview).toHaveBeenCalledWith(expect.objectContaining({ uri: CACHED }), {
      title: 'Plan',
      mimeType: 'application/pdf',
    });
  });

  it('downloads the file', async () => {
    await openPdf(api, document);
    expect(File.downloadFileAsync).toHaveBeenCalledWith(
      'https://api.example.com/files/d1',
      expect.objectContaining({ uri: CACHED }),
      { idempotent: true },
    );
  });

  it('uses the offline copy without asking the server', async () => {
    await openPdf(api, document, 'file:///document/offline/d1-2.pdf');
    expect(mockCopied).toEqual([['file:///document/offline/d1-2.pdf', CACHED]]);
    expect(download).not.toHaveBeenCalled();
  });

  it('opens one it opened before without a connection', async () => {
    mockOnDisk.add(CACHED);
    await openPdf(api, document);
    expect(download).not.toHaveBeenCalled();
  });
});
